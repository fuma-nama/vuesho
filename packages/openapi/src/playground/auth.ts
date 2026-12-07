// Ported from `packages/openapi/src/playground/auth.tsx` of Fumadocs.

import {
  computed,
  onMounted,
  shallowRef,
  toRaw,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import { DataEngine, objectGet, useListener, type Stf } from "@vuesho/stf";
import { useOpenAPI, type OpenAPIRuntime } from "../client/create-page";
import { useOperation } from "../client/operation";
import { useServer } from "../client/use-server";
import type { RawRequestData } from "../requests";
import { oauthPageKey, oauthReturnedKey } from "../route";
import type { OAuthFlows, SecuritySchemeObject } from "../types";
import {
  createAuthFields,
  getRequirements,
  mask,
  selectInitialRequirement,
  type AuthField,
  type AuthFieldsOptions,
  type AuthRequirement,
} from "./auth-fields";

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

interface OAuthFlowData extends OAuthClient {
  state: string;
  redirect_uri: string;
  token_url?: string;
  code_verifier?: string;
}

interface PendingFlow {
  scheme: string;
  origin?: string;
  data: unknown;
  oauth?: true;
}

const pendingFlowKey = "vuesho-openapi-flow";

function leavePage(url: string | URL, flow: PendingFlow, redirectUrl?: string) {
  sessionStorage.setItem(pendingFlowKey, JSON.stringify(flow));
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
      redirect_uri: new URL(redirectUrl ?? window.location.pathname, window.location.origin).href,
      token_url: "tokenUrl" in flow ? endpoint(flow.tokenUrl!) : undefined,
    };

    const url = new URL(flow.authorizationUrl!, serverUrl);
    url.searchParams.set("response_type", type === "implicit" ? "token" : "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", data.redirect_uri);
    url.searchParams.set("scope", scope);
    url.searchParams.set("state", data.state);
    if (type === "authorizationCode") {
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

    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: device.device_code,
    });
    const expiresAt = Date.now() + device.expires_in * 1000;
    let interval = (device.interval ?? 5) * 1000;
    while (Date.now() < expiresAt) {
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
    const grants = new Set(config.grant_types_supported ?? ["authorization_code", "implicit"]);
    const scopes: Record<string, string> = {};
    for (const scope of config.scopes_supported ?? []) scopes[scope] = "";

    const flows: OAuthFlows = {};
    if (authorizationUrl && tokenUrl && grants.has("authorization_code")) {
      flows.authorizationCode = { authorizationUrl, tokenUrl, scopes };
    }
    if (authorizationUrl && grants.has("implicit")) flows.implicit = { authorizationUrl, scopes };
    if (tokenUrl && grants.has("password")) flows.password = { tokenUrl, scopes };
    if (tokenUrl && grants.has("client_credentials")) {
      flows.clientCredentials = { tokenUrl, scopes };
    }
    if (
      deviceAuthorizationUrl &&
      tokenUrl &&
      grants.has("urn:ietf:params:oauth:grant-type:device_code")
    ) {
      flows.deviceAuthorization = { deviceAuthorizationUrl, tokenUrl, scopes };
    }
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

let returnedFlow: ReturnedFlow | null | undefined;

function getReturnedFlow(): ReturnedFlow | undefined {
  if (returnedFlow === undefined) {
    try {
      const stored = sessionStorage.getItem(pendingFlowKey);
      const returnedUrl = sessionStorage.getItem(oauthReturnedKey);
      sessionStorage.removeItem(pendingFlowKey);
      sessionStorage.removeItem(oauthReturnedKey);
      returnedFlow = stored
        ? {
            ...(JSON.parse(stored) as PendingFlow),
            url: new URL(returnedUrl ?? window.location.href),
          }
        : null;
    } catch {
      // With blocked storage, no flow could leave the page.
      returnedFlow = null;
    }
  }
  return returnedFlow ?? undefined;
}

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

class PageAuth {
  readonly stf: Stf = { dataEngine: new DataEngine({ auth: {} }) };
  readonly state = shallowRef<OAuthFlowState>({ isLoading: false, store: {} });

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

/**
 * Gives the auth fields of an API playground: the values it stores, and the request data they encode into.
 */
export function useAuthFields(
  _engine: DataEngine,
  options: MaybeRefOrGetter<AuthFieldsOptions> = {},
): AuthFields {
  const page = usePlaygroundAuth().stf.dataEngine;
  const runtime = useOpenAPI();

  const requirements = computed(() =>
    getRequirements(runtime.value.doc, toValue(options).operation),
  );

  const selected = shallowRef(selectInitialRequirement(requirements.value));
  watch(requirements, (list) => {
    selected.value = selectInitialRequirement(list);
  });

  const fields = computed(() =>
    createAuthFields(
      requirements.value[selected.value],
      runtime.value.storageKeyPrefix,
      toValue(options),
    ),
  );

  // The source writes only the fields under the key that changed, which `useListener` of `@vuesho/stf` doesn't give.
  useListener({
    stf: page,
    field: ["auth"],
    onUpdate() {
      for (const field of fields.value) {
        const value = page.get(field.fieldName);

        try {
          if (value != null) sessionStorage.setItem(field.storageKey, JSON.stringify(value));
        } catch {
          // With blocked storage, the value lasts until the page reloads.
        }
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
        auth: masked ? mask(auth) : auth,
      });
      const data = cloned as unknown as RawRequestData & { auth?: unknown };
      for (const field of fields.value) {
        field.provider.onRequest!(data, objectGet(data, field.fieldName), field);
      }

      delete data.auth;
      return cloned;
    },
    init() {
      for (const field of fields.value) {
        page.init(field.fieldName, () => {
          try {
            const stored = sessionStorage.getItem(field.storageKey);
            const parsed: unknown = stored ? JSON.parse(stored) : undefined;
            if (typeof parsed === typeof field.defaultValue) return parsed;
          } catch {
            // Blocked storage or a malformed value.
          }
          return field.defaultValue;
        });
      }

      return () => {};
    },
  };
}
