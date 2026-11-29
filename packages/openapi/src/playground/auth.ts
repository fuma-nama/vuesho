// Ported from `packages/openapi/src/playground/auth.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import {
  computed,
  h,
  onMounted,
  shallowRef,
  toRaw,
  toValue,
  watch,
  type Component,
  type FunctionalComponent,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { DataEngine, objectGet, useListener, type FieldKey, type Stf } from "@vuesho/stf";
import { useOpenAPI, type OpenAPIRuntime } from "../client/create-page";
import { useOperation } from "../client/operation";
import { useServer } from "../client/use-server";
import type { RawRequestData } from "../requests";
import { oauthPageKey, oauthReturnedKey } from "../route";
import type { OAuthFlows, OperationObject, SecuritySchemeObject } from "../types";

/** The URL that requests `url` through the proxy at `proxyUrl`, as `createBrowserFetcher()` does. */
function proxied(url: string, proxyUrl?: string): string {
  if (!proxyUrl) return url;
  const out = new URL(proxyUrl, document.baseURI);
  out.searchParams.append("url", url);
  return out.href;
}

interface OAuthClient {
  client_id: string;
  client_secret: string;
  client_auth: NonNullable<OAuthFlowInput["clientAuth"]>;
}

/** The data of an `implicit` or `authorizationCode` flow that left the page. */
interface OAuthFlowData extends OAuthClient {
  state: string;
  redirect_uri: string;
  token_url?: string;
  /** The PKCE code verifier of `authorizationCode`. */
  code_verifier?: string;
}

/** A flow that left the page, kept in `sessionStorage` until it returns. */
interface PendingFlow {
  /** The name of the security scheme. */
  scheme: string;
  /** Where the flow started, like an operation. */
  origin?: string;
  /** The data the flow left the page with. */
  data: unknown;
  /** An OAuth flow started without `redirect`, which the page finishes. */
  oauth?: true;
}

const pendingFlowKey = "vuesho-openapi-flow";

function leavePage(url: string | URL, flow: PendingFlow, redirectUrl?: string) {
  sessionStorage.setItem(pendingFlowKey, JSON.stringify(flow));
  // The OAuth page of the site sends users back to this path.
  if (redirectUrl) sessionStorage.setItem(oauthPageKey, window.location.pathname);
  window.location.replace(url);
}

export type OAuthFlowType = keyof OAuthFlows;

export interface OAuthFlowInput {
  /** The name of the security scheme. */
  schemeId: string;
  scopes: string[];
  clientId?: string;
  clientSecret?: string;
  username?: string;
  password?: string;
  /**
   * Where token requests send the client credentials. `header`, with HTTP Basic, applies only with a client secret;
   * otherwise the `client_id` goes in the body.
   *
   * @defaultValue 'header'
   */
  clientAuth?: "body" | "header";
  /** The URL of the selected server, which the relative URLs of the flow resolve against. */
  serverUrl: string;
  /** The URL of the OAuth page of the site. Defaults to the page. */
  redirectUrl?: string;
  /**
   * The URL of the proxy of the site, which the requests of confidential clients, those with a client secret, and of
   * devices go through.
   */
  proxyUrl?: string;
  /** Where the flow started, like an operation, which is restored when it returns to the page. */
  origin?: string;
  /**
   * Leaves the page for `implicit` and `authorizationCode`, like the function of `useAuthRedirect()`, and
   * `finishOAuthFlow()` takes `data` when the flow returns. By default, the page finishes these flows, as
   * `usePlaygroundAuth()` describes.
   */
  redirect?: (url: URL, data: unknown) => void;
  /** Shows the code of `deviceAuthorization`. The token resolves once users enter it on the verification page. */
  onUserCode?: (code: DeviceUserCode) => void;
  /** Cancels the flow, like the polling of `deviceAuthorization`. */
  signal?: AbortSignal;
}

export interface DeviceUserCode {
  /** The code users enter on the verification page. */
  userCode: string;
  verificationUri: string;
  /** The verification page with the code filled in. */
  verificationUriComplete?: string;
}

interface DeviceAuthorizationResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval?: number;
}

/**
 * Runs an OAuth flow and resolves its token. An `openIdConnect` scheme runs the flows of its OpenID Connect
 * configuration. `implicit` and `authorizationCode` leave the page instead, as `redirect` describes.
 */
export async function requestOAuthToken(
  scheme: SecuritySchemeObject,
  type: OAuthFlowType,
  {
    schemeId,
    scopes,
    clientId = "",
    clientSecret = "",
    username = "",
    password = "",
    clientAuth = "header",
    serverUrl,
    redirectUrl,
    proxyUrl,
    origin,
    redirect,
    onUserCode,
    signal,
  }: OAuthFlowInput,
): Promise<string | undefined> {
  const { flows, error } =
    scheme.type === "openIdConnect"
      ? await discoverOAuthFlows(scheme.openIdConnectUrl!, serverUrl)
      : { flows: (scheme.type === "oauth2" && scheme.flows) || {} };
  if (!flows) throw error;
  // Only public clients are expected to make requests from browsers (RFC 10017 and RFC 8628), so the others go
  // through the proxy.
  const via = clientSecret || type === "deviceAuthorization" ? proxyUrl : undefined;
  const endpoint = (url: string) => proxied(new URL(url, serverUrl).href, via);
  const scope = scopes.join(" ");
  const client: OAuthClient = {
    client_id: clientId,
    client_secret: clientSecret,
    client_auth: clientAuth,
  };

  if (type === "implicit" || type === "authorizationCode") {
    const flow = flows[type];
    if (!flow) return;
    const data: OAuthFlowData = {
      ...client,
      state: crypto.getRandomValues(new Uint32Array(4)).join(""),
      // A redirect URI can't have a fragment.
      redirect_uri: new URL(redirectUrl ?? window.location.pathname, window.location.origin).href,
      token_url: "tokenUrl" in flow ? endpoint(flow.tokenUrl!) : undefined,
    };

    // The params of `authorizationUrl`, like `audience`, are kept.
    const url = new URL(flow.authorizationUrl!, serverUrl);
    url.searchParams.set("response_type", type === "implicit" ? "token" : "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", data.redirect_uri);
    url.searchParams.set("scope", scope);
    url.searchParams.set("state", data.state);
    if (type === "authorizationCode") {
      // PKCE, as RFC 7636 describes.
      data.code_verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(data.code_verifier),
      );
      url.searchParams.set("code_challenge", base64Url(new Uint8Array(challenge)));
      url.searchParams.set("code_challenge_method", "S256");
    }

    if (redirect) redirect(url, data);
    else leavePage(url, { scheme: schemeId, origin, data, oauth: true }, redirectUrl);
    return;
  }

  const flow = flows[type];
  if (!flow?.tokenUrl) return;
  const tokenUrl = endpoint(flow.tokenUrl);

  if (type === "deviceAuthorization") {
    const device = await postForm<DeviceAuthorizationResponse>(
      endpoint(flows.deviceAuthorization!.deviceAuthorizationUrl!),
      new URLSearchParams({ scope }),
      client,
      signal,
    );
    onUserCode?.({
      userCode: device.user_code,
      verificationUri: device.verification_uri,
      verificationUriComplete: device.verification_uri_complete,
    });

    // Poll until users finish, as section 3.5 of RFC 8628 describes.
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: device.device_code,
    });
    const expiresAt = Date.now() + device.expires_in * 1000;
    let interval = (device.interval ?? 5) * 1000;
    while (Date.now() < expiresAt) {
      // The wait ends early when the flow is cancelled, and the request then rejects right away.
      await new Promise((resolve) => {
        setTimeout(resolve, interval);
        signal?.addEventListener("abort", resolve);
      });
      try {
        return await fetchToken(tokenUrl, body, client, signal);
      } catch (e) {
        const code = e instanceof Error ? e.cause : undefined;
        if (code === "slow_down") interval += 5000;
        else if (code !== "authorization_pending") throw e;
      }
    }
    throw new Error("The device code has expired.");
  }

  const body = new URLSearchParams({ scope });
  if (type === "password") {
    body.set("grant_type", "password");
    body.set("username", username);
    body.set("password", password);
  } else {
    body.set("grant_type", "client_credentials");
  }

  return fetchToken(tokenUrl, body, client, signal);
}

/**
 * Finishes an `implicit` or `authorizationCode` flow of `requestOAuthToken()` from the URL it returned to.
 *
 * @returns the token, rejected with the provider's error, or `undefined` when the URL doesn't return from the flow
 */
export function finishOAuthFlow(url: URL, data: unknown): Promise<string> | string | undefined {
  const flow = data as OAuthFlowData;
  const hash = new URLSearchParams(url.hash.slice(1));
  // Only the flow started in this tab is accepted, and `implicit` returns in the hash.
  let params: URLSearchParams;
  if (url.searchParams.get("state") === flow.state) params = url.searchParams;
  else if (hash.get("state") === flow.state) params = hash;
  else return;

  const error = params.get("error");
  if (error) return Promise.reject(oauthError(error, params.get("error_description")));

  const code = params.get("code");
  if (code) {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: flow.redirect_uri,
    });
    if (flow.code_verifier) body.set("code_verifier", flow.code_verifier);
    return fetchToken(flow.token_url!, body, flow);
  }

  const token = params.get("access_token");
  if (token) return `${params.get("token_type") ?? "Bearer"} ${token}`;
}

/** The `error` code of an OAuth 2.0 endpoint becomes the cause. */
function oauthError(error: string, description?: string | null): Error {
  return new Error(description ? `${error}: ${description}` : error, { cause: error });
}

async function postForm<T>(
  url: string,
  body: URLSearchParams,
  { client_id, client_secret, client_auth }: OAuthClient,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (client_auth === "header" && client_secret) {
    // The credentials are form-encoded first, as section 2.3.1 of RFC 6749 requires.
    headers.Authorization = `Basic ${btoa(`${encodeURIComponent(client_id)}:${encodeURIComponent(client_secret)}`)}`;
  } else {
    if (client_id) body.set("client_id", client_id);
    if (client_secret) body.set("client_secret", client_secret);
  }

  const res = await fetch(url, { method: "POST", headers, body, signal });
  const text = await res.text();
  let data: (T & { error?: string; error_description?: string }) | undefined;
  try {
    data = JSON.parse(text);
  } catch {}
  // Some servers answer an error with 200.
  if (res.ok && data && !data.error) return data;
  throw data?.error ? oauthError(data.error, data.error_description) : new Error(text);
}

async function fetchToken(
  url: string,
  body: URLSearchParams,
  client: OAuthClient,
  signal?: AbortSignal,
): Promise<string> {
  const { access_token, token_type = "Bearer" } = await postForm<{
    access_token: string;
    token_type?: string;
  }>(url, body, client, signal);

  return `${token_type} ${access_token}`;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The OAuth 2.0 flows of an OpenID Connect configuration, or why discovering them failed. */
export type OpenIdConnectFlows =
  | { flows: OAuthFlows; error?: never }
  | { flows?: never; error: unknown };

const discovered = new Map<string, Promise<OpenIdConnectFlows>>();

/**
 * Discovers the OAuth 2.0 flows of an OpenID Connect configuration, once per configuration.
 */
function discoverOAuthFlows(configUrl: string, serverUrl: string): Promise<OpenIdConnectFlows> {
  const url = new URL(configUrl, serverUrl).href;
  let result = discovered.get(url);
  if (result) return result;

  result = fetch(url).then(async (res): Promise<OpenIdConnectFlows> => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const config = (await res.json()) as {
      authorization_endpoint?: string;
      token_endpoint?: string;
      device_authorization_endpoint?: string;
      grant_types_supported?: string[];
      scopes_supported?: string[];
    };
    // Some configurations have relative endpoints.
    const resolve = (endpoint?: string) => endpoint && new URL(endpoint, url).href;
    const authorizationUrl = resolve(config.authorization_endpoint);
    const tokenUrl = resolve(config.token_endpoint);
    const deviceAuthorizationUrl = resolve(config.device_authorization_endpoint);
    // This is the default of OpenID Connect Discovery.
    const grants = new Set(config.grant_types_supported ?? ["authorization_code", "implicit"]);
    const scopes: Record<string, string> = {};
    for (const scope of config.scopes_supported ?? []) scopes[scope] = "";

    const flows: OAuthFlows = {};
    if (authorizationUrl && tokenUrl && grants.has("authorization_code"))
      flows.authorizationCode = { authorizationUrl, tokenUrl, scopes };
    if (authorizationUrl && grants.has("implicit")) flows.implicit = { authorizationUrl, scopes };
    if (tokenUrl && grants.has("password")) flows.password = { tokenUrl, scopes };
    if (tokenUrl && grants.has("client_credentials"))
      flows.clientCredentials = { tokenUrl, scopes };
    if (
      deviceAuthorizationUrl &&
      tokenUrl &&
      grants.has("urn:ietf:params:oauth:grant-type:device_code")
    )
      flows.deviceAuthorization = { deviceAuthorizationUrl, tokenUrl, scopes };
    return { flows };
  });
  result = result.catch((error: unknown) => ({ error }));
  discovered.set(url, result);
  return result;
}

/**
 * Gives the OAuth 2.0 flows of an OpenID Connect configuration, or the error of discovering them. A relative URL
 * resolves against the selected server. It is `undefined` while the discovery runs, which starts once mounted.
 */
export function useOpenIdConnectFlows(
  configUrl: MaybeRefOrGetter<string>,
): Readonly<Ref<OpenIdConnectFlows | undefined>> {
  const { resolveUrl } = useServer();
  const result = shallowRef<OpenIdConnectFlows>();

  onMounted(() => {
    watch(
      () => discoverOAuthFlows(toValue(configUrl), resolveUrl()),
      (promise, _, onCleanup) => {
        let current = true;
        onCleanup(() => {
          current = false;
        });
        result.value = undefined;
        void promise.then((value) => {
          if (current) result.value = value;
        });
      },
      { immediate: true },
    );
  });
  return result;
}

/**
 * Returns a function that leaves the page for the flow of a field, like signing in. When the page loads again, the
 * playground reopens, and `onReturn` gets the URL and the `data` of the flow.
 */
export function useAuthRedirect(
  field: MaybeRefOrGetter<AuthField>,
  onReturn?: (url: URL, data: unknown) => void,
): (url: string | URL, data?: unknown) => void {
  const runtime = useOpenAPI();
  const operation = useOperation();
  const { returned } = usePlaygroundAuth();
  const origin = () => `${operation.value.method} ${operation.value.path}`;

  // `onReturn` gets the flow once, which ends it.
  watch(
    returned,
    (flow) => {
      if (!onReturn || !flow || flow.oauth) return;
      if (flow.scheme !== toValue(field).schemeId || flow.origin !== origin()) return;
      if (!endReturnedFlow(flow)) return;
      window.history.replaceState(null, "", window.location.pathname);
      onReturn(flow.url, flow.data);
    },
    { immediate: true },
  );

  return (url, data) =>
    leavePage(
      url,
      { scheme: toValue(field).schemeId, origin: origin(), data },
      runtime.value.oauthRedirectUrl,
    );
}

type TokenInfo =
  | {
      type: "authorization_code";
      client_id: string;
      client_secret: string;
      client_auth: OAuthClient["client_auth"];
      token: string;
    }
  | {
      type: "implicit";
      client_id: string;
      token: string;
    };

interface ReturnedFlow extends PendingFlow {
  url: URL;
}

/** The flow that returned to the page, until it is handled. It is taken out of `sessionStorage` once read. */
let returnedFlow: ReturnedFlow | null | undefined;

function getReturnedFlow(): ReturnedFlow | undefined {
  if (returnedFlow === undefined) {
    const stored = sessionStorage.getItem(pendingFlowKey);
    // A flow through the OAuth page of the site returned to the URL it stored; any other returned to this page.
    const returnedUrl = sessionStorage.getItem(oauthReturnedKey);
    sessionStorage.removeItem(pendingFlowKey);
    sessionStorage.removeItem(oauthReturnedKey);
    returnedFlow = stored
      ? {
          ...(JSON.parse(stored) as PendingFlow),
          url: new URL(returnedUrl ?? window.location.href),
        }
      : null;
  }
  return returnedFlow ?? undefined;
}

/** Marks the returned flow as handled, and gives `false` when it already was. */
function endReturnedFlow(flow: ReturnedFlow): boolean {
  if (returnedFlow !== flow) return false;
  returnedFlow = null;
  return true;
}

const finishing = new WeakSet<ReturnedFlow>();

interface OAuthFlowState {
  /** Whether the page is finishing the returned OAuth flow. */
  isLoading: boolean;
  error?: unknown;
  /** The token info of the OAuth flow the page finished, by scheme. */
  store: Record<string, TokenInfo | undefined>;
}

export interface PlaygroundAuthState {
  /** Whether the page is finishing the returned OAuth flow. */
  isLoading: Readonly<Ref<boolean>>;
  error: Readonly<Ref<unknown>>;
  /** The token info of the OAuth flow the page finished, by scheme. */
  store: Readonly<Ref<Record<string, TokenInfo | undefined>>>;
  /** The values of the security schemes, which the playgrounds of the page share. */
  stf: Stf;
  /**
   * The flow that returned to the page, until it is handled. It is read once mounted, so the server renders without
   * it.
   */
  returned: Readonly<Ref<ReturnedFlow | undefined>>;
  /** The `origin` of the flow that returned to the page. */
  origin: Readonly<Ref<string | undefined>>;
}

/** The first playground of a page creates its auth, which the others share. */
class PageAuth {
  readonly stf: Stf = { dataEngine: new DataEngine({ auth: {} }) };
  readonly state = shallowRef<OAuthFlowState>({ isLoading: false, store: {} });

  /** Once a playground is mounted, the page finishes the OAuth flows started without `redirect`. */
  start() {
    const returned = getReturnedFlow();
    if (returned?.oauth && !finishing.has(returned)) {
      finishing.add(returned);
      void this.finish(returned);
    }
  }

  private async finish(flow: ReturnedFlow) {
    this.state.value = { isLoading: true, store: {} };
    try {
      const result = finishOAuthFlow(flow.url, flow.data);
      if (result !== undefined) window.history.replaceState(null, "", window.location.pathname);
      // Users may come back without finishing the flow.
      const token = await result;
      const store: OAuthFlowState["store"] = {};
      if (token !== undefined) {
        this.stf.dataEngine.update(["auth", flow.scheme], token);
        const { client_id, client_secret, client_auth } = flow.data as OAuthFlowData;
        store[flow.scheme] =
          typeof result === "string"
            ? { type: "implicit", client_id, token }
            : { type: "authorization_code", client_id, client_secret, client_auth, token };
      }
      this.state.value = { isLoading: false, store };
    } catch (error) {
      this.state.value = { isLoading: false, error, store: {} };
    } finally {
      endReturnedFlow(flow);
    }
  }
}

const pages = new WeakMap<Readonly<Ref<OpenAPIRuntime>>, PageAuth>();

/**
 * Gives the auth of the page: the values of the security schemes, and the flow that returned to it.
 */
export function usePlaygroundAuth(): PlaygroundAuthState {
  const runtime = useOpenAPI();
  let page = pages.get(runtime);
  if (!page) {
    page = new PageAuth();
    pages.set(runtime, page);
  }
  const { state } = page;
  // The server and hydration render without the returned flow.
  const returned = shallowRef<ReturnedFlow>();
  onMounted(() => {
    returned.value = getReturnedFlow();
    page.start();
  });

  return {
    isLoading: computed(() => state.value.isLoading),
    error: computed(() => state.value.error),
    store: computed(() => state.value.store),
    stf: page.stf,
    returned,
    origin: computed(() => returned.value?.origin),
  };
}

export interface AuthRequirement {
  /** The ID of the security scheme. */
  id: string;
  scopes: string[];
  scheme: SecuritySchemeObject;
}

/**
 * How the playground handles a security scheme: its rows, and how its value authorizes requests. An option left out
 * comes from the next provider of the scheme, and then from the built-in one.
 */
export interface AuthProvider {
  /** The ID of the security schemes it handles, or a function. Without it, the provider handles every scheme. */
  on?: string | ((item: AuthRequirement) => boolean);
  /** The component of the rows of the field. */
  render?: Component<AuthRenderProps>;
  /** Writes the value into the request data, for sending and for code usages. */
  onRequest?: (data: RawRequestData, value: unknown, field: AuthField) => void;
}

export interface AuthRenderProps {
  field: AuthField;
  /**
   * A row that edits the value, or its property at `path`. `start` is also a slot of the same name, and the slot `end`
   * goes after the input, like a button that fills the value.
   */
  Value: Component<{
    name: string;
    type?: string;
    description?: string;
    /** A secret string by default, entered in a password input. */
    schema?: Exclude<JsonSchema, boolean>;
    path?: string;
    /** A fixed text before the input, like the scheme of a token. */
    start?: string;
  }>;
  /** A row that opens `component` in a panel. `title` is also a slot of the same name. */
  Panel: Component<{ title?: string; component: Component<AuthPanelProps> }>;
}

export interface AuthPanelProps {
  field: AuthField;
  /** Goes back to the request. */
  close: () => void;
}

export interface AuthField {
  schemeId: string;
  scheme: SecuritySchemeObject;
  scopes: string[];
  /** The field that holds its value, in the auth values of the page. */
  fieldName: FieldKey;
  /** The `sessionStorage` key of its value, which is kept while the tab is open. */
  storageKey: string;
  defaultValue: unknown;
  provider: AuthProvider;
}

const BasicRows: FunctionalComponent<AuthRenderProps> = ({ field, Value }) => [
  h(Value, {
    name: "username",
    type: "basic",
    description: field.scheme.description,
    path: "username",
    schema: { type: "string" },
  }),
  h(Value, { name: "password", path: "password" }),
];

const ApiKeyRow: FunctionalComponent<AuthRenderProps> = ({ field: { scheme }, Value }) =>
  scheme.type === "apiKey"
    ? h(Value, { name: scheme.name!, type: scheme.in, description: scheme.description })
    : null;

const BearerRow: FunctionalComponent<AuthRenderProps> = ({ field: { scheme }, Value }) =>
  h(Value, {
    name: "Authorization",
    type: "header",
    start: getAuthScheme(scheme),
    description: scheme.description,
  });

const builtinProviders: AuthProvider[] = [
  {
    on: ({ scheme }) => scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic",
    render: BasicRows,
    onRequest(data, value) {
      const { username, password } = value as Record<string, string>;
      data.header.Authorization = `Basic ${btoa(`${username}:${password}`)}`;
    },
  },
  {
    on: ({ scheme }) => scheme.type === "apiKey",
    render: ApiKeyRow,
    onRequest(data, value, { scheme }) {
      if (scheme.type === "apiKey") data[scheme.in as "header"][scheme.name!] = value;
    },
  },
  {
    // The browser presents its client certificate instead.
    on: ({ scheme }) => scheme.type === "mutualTLS",
    render: () => null,
    onRequest() {},
  },
  {
    render: BearerRow,
    onRequest(data, value, { scheme }) {
      const token = value as string;
      // Readers paste whole header values too, like `Bearer <token>`.
      data.header.Authorization = token.includes(" ") ? token : `${getAuthScheme(scheme)} ${token}`;
    },
  },
];

function findProvider(providers: AuthProvider[] = [], item: AuthRequirement): AuthProvider {
  const match = ({ on }: AuthProvider) => {
    if (on === undefined) return true;
    return typeof on === "string" ? on === item.id : on(item);
  };
  let provider = builtinProviders.find(match)!;

  for (let i = providers.length - 1; i >= 0; i--) {
    if (match(providers[i])) provider = { ...provider, ...providers[i] };
  }
  return provider;
}

function getDefaultValue(scheme: SecuritySchemeObject): unknown {
  if (scheme.type === "mutualTLS") return null;
  if (scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic")
    return { username: "", password: "" };
  return "";
}

/** Gives the scheme of the `Authorization` header, like `Bearer`. */
function getAuthScheme(scheme: SecuritySchemeObject): string {
  if (scheme.type !== "http" || !scheme.scheme) return "Bearer";
  return `${scheme.scheme[0].toUpperCase()}${scheme.scheme.slice(1)}`;
}

export interface AuthFields {
  /** The security requirements of the operation, any one of which authorizes the request. */
  requirements: Readonly<Ref<AuthRequirement[][]>>;
  /** The index of the selected requirement, `-1` when the operation needs no authorization. */
  selected: Readonly<Ref<number>>;
  select: (index: number) => void;
  /** The fields of the selected requirement. */
  fields: Readonly<Ref<AuthField[]>>;
  /**
   * Encodes the auth values of the page into request data, like the form values.
   *
   * @param masked - replaces the values with `********`, for code usages
   */
  mapValues: <T>(values: T, masked?: boolean) => T;
  /** Restores the stored values of the fields, and returns a cleanup. */
  init: () => () => void;
}

export interface AuthFieldsOptions {
  /** The operation to authorize. Defaults to the security of the document. */
  operation?: OperationObject;

  /** Providers that handle security schemes, before the built-in providers. */
  providers?: AuthProvider[];

  /** Changes the generated fields, like their default values. */
  transform?: (fields: AuthField[]) => AuthField[];
}

/**
 * Gives the auth fields of an API playground: the values it stores, and the request data they encode into.
 */
export function useAuthFields(
  _engine: DataEngine,
  options: MaybeRefOrGetter<AuthFieldsOptions> = {},
): AuthFields {
  const page = usePlaygroundAuth().stf.dataEngine;
  const runtime = useOpenAPI();

  const requirements = computed<AuthRequirement[][]>(() => {
    const { dereferenced, resolve } = runtime.value.doc;
    const schemes = dereferenced.components?.securitySchemes;
    const out: AuthRequirement[][] = [];
    if (!schemes) return out;

    for (const map of toValue(options).operation?.security ?? dereferenced.security ?? []) {
      const list: AuthRequirement[] = [];

      for (const [id, scopes] of Object.entries(map)) {
        const scheme = resolve(schemes[id]);
        if (scheme) list.push({ id, scopes, scheme });
      }

      if (list.length > 0) out.push(list);
    }

    return out;
  });

  const selected = shallowRef(selectInitialRequirement(requirements.value));
  // A new list of requirements selects again.
  watch(requirements, (list) => {
    selected.value = selectInitialRequirement(list);
  });

  const fields = computed<AuthField[]>(() => {
    const requirement = selected.value === -1 ? null : requirements.value[selected.value];
    if (!requirement) return [];
    const { providers, transform } = toValue(options);
    const { storageKeyPrefix } = runtime.value;

    const out = requirement.map((item): AuthField => ({
      schemeId: item.id,
      scheme: item.scheme,
      scopes: item.scopes,
      fieldName: ["auth", item.id],
      storageKey: `${storageKeyPrefix}auth-${item.id}`,
      defaultValue: getDefaultValue(item.scheme),
      provider: findProvider(providers, item),
    }));

    return transform ? transform(out) : out;
  });

  // The values of the fields are kept for the session. The source writes only the fields under the key that changed,
  // which `useListener` of `@vuesho/stf` doesn't give, so a change of an auth field writes every selected field again.
  // The other fields of the form, like the body, don't.
  useListener({
    stf: page,
    field: ["auth"],
    onUpdate() {
      for (const field of fields.value) {
        const value = page.get(field.fieldName);

        if (value != null) sessionStorage.setItem(field.storageKey, JSON.stringify(value));
      }
    },
  });

  return {
    requirements,
    selected,
    select(index) {
      selected.value = index;
    },
    fields,
    mapValues(values, masked) {
      // `structuredClone()` takes the plain values, not the reactive ones.
      const auth = toRaw(page.get(["auth"])) ?? {};
      const cloned = structuredClone({
        ...values,
        auth: masked
          ? JSON.parse(JSON.stringify(auth), (_, v) =>
              typeof v === "string" && v ? "********" : v,
            )
          : auth,
      });
      const data = cloned as unknown as RawRequestData & { auth?: unknown };
      for (const field of fields.value)
        field.provider.onRequest!(data, objectGet(data, field.fieldName), field);

      delete data.auth;
      return cloned;
    },
    init() {
      for (const field of fields.value) {
        page.init(field.fieldName, () => {
          const stored = sessionStorage.getItem(field.storageKey);
          const parsed: unknown = stored ? JSON.parse(stored) : undefined;
          return typeof parsed === typeof field.defaultValue ? parsed : field.defaultValue;
        });
      }

      return () => {};
    },
  };
}

/** Selects the first requirement without deprecated schemes, or `-1` without requirements. */
function selectInitialRequirement(requirements: AuthRequirement[][]): number {
  if (requirements.length === 0) return -1;
  const idx = requirements.findIndex((req) => req.every((item) => !item.scheme.deprecated));

  return idx !== -1 ? idx : 0;
}
