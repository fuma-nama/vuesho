// Ported from `packages/openapi/src/playground/use-playground.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import {
  computed,
  onMounted,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import { DataEngine, type DefaultValue, type FieldKey, type Stf } from "@vuesho/stf";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { useOpenAPI } from "../client/create-page";
import { useExampleRequests, useOperation } from "../client/operation";
import { useServer } from "../client/use-server";
import { getPreferredType } from "../document/schema";
import { encodeRequestData, pathnameFromRequest, type RawRequestData } from "../requests";
import {
  requestOAuthToken,
  useAuthFields,
  usePlaygroundAuth,
  type AuthField,
  type AuthProvider,
  type AuthRequirement,
  type OAuthFlowInput,
  type OAuthFlowType,
} from "./auth";
import {
  createBrowserFetcher,
  type BrowserFetcherOptions,
  type FetchResult,
} from "fumadocs-openapi/playground";

/** The form of a playground, whose `auth` is the auth values of the page. */
class PlaygroundForm extends DataEngine {
  private readonly auth: DataEngine;

  constructor(defaultValues: NonNullable<object>, auth: DataEngine) {
    super(defaultValues);
    this.auth = auth;
  }

  override get(key: FieldKey) {
    return key[0] === "auth" ? this.auth.get(key) : super.get(key);
  }

  override init(key: FieldKey, defaultValue?: DefaultValue) {
    return key[0] === "auth" ? this.auth.init(key, defaultValue) : super.init(key, defaultValue);
  }

  override update(key: FieldKey, value: unknown) {
    return key[0] === "auth" ? this.auth.update(key, value) : super.update(key, value);
  }

  override delete(key: FieldKey) {
    return key[0] === "auth" ? this.auth.delete(key) : super.delete(key);
  }
}

export interface PlaygroundOptions {
  /** Providers that handle security schemes, before the built-in providers. */
  authProviders?: AuthProvider[];
  /** Changes the auth fields, like their default values. */
  transformAuthInputs?: (fields: AuthField[]) => AuthField[];
  /** Options for the fetcher that sends the playground's requests in the browser. */
  fetchOptions?: BrowserFetcherOptions;
}

export interface RequestBodyInfo {
  /** The preferred one of its media types. */
  mediaType: string;
  schema: JsonSchema;
}

export interface PlaygroundAuth {
  /** The security requirements of the operation, any one of which authorizes the request. */
  requirements: Readonly<Ref<AuthRequirement[][]>>;
  /** The index of the selected requirement, `-1` when the operation needs no authorization. */
  selected: Readonly<Ref<number>>;
  select: (index: number) => void;
  /** The fields of the selected requirement. */
  fields: Readonly<Ref<AuthField[]>>;
  /**
   * Gets the access token of an OAuth 2.0 or OpenID Connect field, and writes it into the field.
   *
   * `implicit` and `authorizationCode` leave the page without a token. The page finishes them when they return, and
   * sets `flowReturned`.
   */
  authorize: (field: AuthField, input: OAuthInput) => Promise<string | undefined>;
  /** Whether a flow started here has returned to the page. */
  flowReturned: Readonly<Ref<boolean>>;
}

export interface OAuthInput extends Pick<
  OAuthFlowInput,
  "clientId" | "clientSecret" | "username" | "password" | "clientAuth" | "onUserCode" | "signal"
> {
  type: OAuthFlowType;
  /** Defaults to the scopes the operation requires. */
  scopes?: string[];
}

export interface PlaygroundResponse {
  /** Unique among the responses of a playground. */
  id: number;
  result: FetchResult;
}

export interface Playground {
  /** The form, which holds the `path`, `query`, `header`, `cookie` and `body` of the request. */
  stf: Readonly<Ref<Stf>>;
  /** The request body edited in the form. */
  body: Readonly<Ref<RequestBodyInfo | undefined>>;
  auth: PlaygroundAuth;
  /** Sends the request of the form. */
  send: () => Promise<void>;
  isSending: Readonly<Ref<boolean>>;
  /** The response of the last request. */
  response: Readonly<Ref<PlaygroundResponse | undefined>>;
  clearResponse: () => void;
}

/**
 * Gives the state of an API playground under `<OperationProvider />`: a form that starts from the selected example
 * request, its auth, and the request it sends. Edits are synced to the example request, so code usages follow them.
 */
export function usePlayground(options: MaybeRefOrGetter<PlaygroundOptions> = {}): Playground {
  const runtime = useOpenAPI();
  const operation = useOperation();
  const { items: examples, selected, update } = useExampleRequests();
  const { resolveUrl } = useServer();
  // OAuth flows return to the playground of this origin.
  const origin = () => `${operation.value.method} ${operation.value.path}`;
  const page = usePlaygroundAuth();
  // The scheme of a flow that left this playground and returned.
  const returnedScheme = computed(() =>
    page.returned.value?.origin === origin() ? page.returned.value.scheme : undefined,
  );
  const response = shallowRef<PlaygroundResponse>();
  const isSending = shallowRef(false);
  const body = computed<RequestBodyInfo | undefined>(() => {
    const { requestBody } = operation.value;
    if (!requestBody) return;
    const mediaType = getPreferredType(requestBody.content)!;
    return { mediaType, schema: requestBody.content[mediaType].schema ?? true };
  });

  const stf = computed<Stf>(() => {
    const data = examples.value.find((example) => example.id === selected.value)?.data;
    const defaultValues = {
      path: data?.path ?? {},
      query: data?.query ?? {},
      header: data?.header ?? {},
      cookie: data?.cookie ?? {},
      body: data?.body ?? {},
    };

    return { dataEngine: new PlaygroundForm(defaultValues, page.stf.dataEngine) };
  });
  const auth = useAuthFields(stf.value.dataEngine, () => ({
    operation: operation.value.operation,
    providers: toValue(options).authProviders,
    transform: toValue(options).transformAuthInputs,
  }));

  function getRequestData(masked?: boolean): RawRequestData {
    return auth.mapValues(
      {
        ...(stf.value.dataEngine.getData() as Omit<RawRequestData, "method" | "bodyMediaType">),
        method: operation.value.method,
        bodyMediaType: body.value?.mediaType,
      },
      masked,
    );
  }

  // Code usages show the request without its secrets.
  const syncExample = () => update(getRequestData(true));

  // The requirement of the returned flow is selected.
  watch(
    returnedScheme,
    (scheme) => {
      if (scheme === undefined) return;
      const idx = auth.requirements.value.findIndex((req) =>
        req.some((item) => item.id === scheme),
      );
      if (idx !== -1) auth.select(idx);
    },
    { immediate: true },
  );

  // Once mounted, the auth values are restored, then the edits are synced with a delay.
  onMounted(() => {
    watch(
      [() => stf.value.dataEngine, auth.fields],
      ([engine], _, onCleanup) => {
        const reset = auth.init();
        syncExample();
        let timer: number | undefined;
        // An edit of the form, or of the auth values of the page.
        const stop = watch(
          () => [engine.get([]), engine.get(["auth"])],
          () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(syncExample, 400);
          },
          { deep: true },
        );
        onCleanup(() => {
          stop();
          window.clearTimeout(timer);
          reset();
        });
      },
      { immediate: true },
    );
  });

  return {
    stf,
    body,
    auth: {
      requirements: auth.requirements,
      selected: auth.selected,
      select: auth.select,
      fields: auth.fields,
      async authorize(field, { type, scopes = field.scopes, ...input }) {
        const token = await requestOAuthToken(field.scheme, type, {
          ...input,
          scopes,
          schemeId: field.schemeId,
          serverUrl: resolveUrl(),
          redirectUrl: runtime.value.oauthRedirectUrl,
          proxyUrl: runtime.value.proxyUrl,
          origin: origin(),
        });
        if (token) stf.value.dataEngine.update(field.fieldName, token);
        return token;
      },
      flowReturned: computed(() => returnedScheme.value !== undefined),
    },
    isSending,
    response,
    async send() {
      if (isSending.value) return;
      isSending.value = true;
      const { path, parameters: groups } = operation.value;
      const { mediaAdapters, proxyUrl } = runtime.value;
      const parameters = groups.flatMap((group) => group.items);
      let result: FetchResult;
      try {
        const data = encodeRequestData(getRequestData(), mediaAdapters, parameters);
        const fetcher = createBrowserFetcher(mediaAdapters, {
          proxyUrl,
          ...toValue(options).fetchOptions,
        });
        result = await fetcher.fetch(resolveUrl(pathnameFromRequest(path, data)), data);
      } catch (e) {
        result = { type: "client_error", url: path, message: String(e) };
      }

      response.value = { id: (response.value?.id ?? 0) + 1, result };
      isSending.value = false;
    },
    clearResponse() {
      response.value = undefined;
    },
  };
}
