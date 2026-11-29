// Ported from `packages/graphql/src/playground/use-playground.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";
import { isRequiredArgument, type GraphQLField } from "graphql";
import { isPlainObject, useDataEngine, useStf, type Stf } from "@vuesho/stf";
import { addLogEntry } from "@vuesho/api-docs/ui/components/playground/log";
import { useRenderContext } from "../client/create-page";
import { useOperation } from "../client/operation";
import type { OperationExample } from "../examples/generate";
import {
  executeGraphQL,
  subscribeGraphQL,
  type PlaygroundRequest,
  type PlaygroundResult,
} from "@fumadocs/graphql/playground";
import { getEndpointOrigin, readStored, writeStored } from "./storage";
import { syncOperationVariables } from "./variables";

export type ConnectionStatus = "closed" | "connecting" | "open";

export interface LogEntry {
  /** Unique in the log. */
  id: number;
  time: number;
  type: "subscribed" | "next" | "error" | "completed" | "stopped";
  /** The result of `next`, the endpoint of `subscribed`, or the `SubscriptionError` of `error`. */
  data?: unknown;
}

export interface PlaygroundResponse {
  /** Unique among the responses of a playground. */
  id: number;
  /** The endpoint it was sent to. */
  url: string;
  result: PlaygroundResult;
}

export interface Playground {
  /** The form, which holds the `variables` and the `headers` of the request. */
  stf: Stf;
  /** The endpoint, empty until `open()` restores it. */
  url: Readonly<Ref<string>>;
  /** Changes the endpoint. The headers are kept by the origin of the endpoint, so a new origin swaps them. */
  changeUrl: (url: string) => void;
  query: Readonly<Ref<string>>;
  setQuery: (query: string) => void;
  /** The index of the example in the editor and the form. */
  loaded: Readonly<Ref<number>>;
  example: Readonly<Ref<OperationExample | undefined>>;
  /** Selects an example on the page, and loads it. */
  select: (index: number) => void;
  /** Loads the selected example again. */
  reset: () => void;
  /**
   * Runs when the dialog opens: restores the endpoint and the headers of earlier visits, and loads the example selected
   * on the page.
   */
  open: () => void;
  /** Sends a query or a mutation, whose result becomes `response`. */
  send: () => Promise<void>;
  isSending: Readonly<Ref<boolean>>;
  response: Readonly<Ref<PlaygroundResponse | undefined>>;
  clearResponse: () => void;
  /** Starts a subscription, whose events are added to `log`. */
  subscribe: () => void;
  stop: () => void;
  status: Readonly<Ref<ConnectionStatus>>;
  log: Readonly<Ref<LogEntry[]>>;
  clearLog: () => void;
}

const addEntry = addLogEntry<LogEntry>;

/** The variables and the headers to send, from the JSON of the data of the form, which has no `undefined` value. */
export function toRequestValues(json: string): Pick<PlaygroundRequest, "variables" | "headers"> {
  const { variables, headers } = JSON.parse(json) as {
    variables: unknown;
    headers: Record<string, string>;
  };

  return {
    variables:
      isPlainObject(variables) && Object.keys(variables).length === 0 ? undefined : variables,
    headers,
  };
}

/** Gives the variables and the headers that the form under `<StfProvider>` sends, which follow its edits. */
export function useRequestValues(): Readonly<
  Ref<Pick<PlaygroundRequest, "variables" | "headers">>
> {
  const engine = useDataEngine();
  // `get([])` reads the form through its reactive values, so the computed follows nested edits too.
  const json = computed(() => JSON.stringify(engine.value.get([])));
  return computed(() => toRequestValues(json.value));
}

/** The optional arguments that have values, as a string to compare. */
function getSetArguments(field: GraphQLField<unknown, unknown>, variables: unknown): string {
  let out = "";
  if (!isPlainObject(variables)) return out;
  for (const arg of field.args) {
    if (!isRequiredArgument(arg) && variables[arg.name] !== undefined) out += `${arg.name},`;
  }
  return out;
}

/**
 * Gives the playground of the operation under `<OperationProvider>`, with the `playground` options of the page: the
 * form of a request, which starts from the selected example, and the request it sends, or the subscription it starts.
 */
export function usePlayground(): Playground {
  const ctx = useRenderContext();
  const options = ctx.playground ?? {};
  const operation = useOperation();
  // The example in the editor and the form. The selected one loads when the dialog opens.
  const loaded = shallowRef(operation.value.selected);
  const example = computed(() => operation.value.examples.at(loaded.value));
  // It is restored with its headers when the dialog first opens.
  const url = shallowRef("");
  const query = shallowRef(example.value?.query ?? "");
  const stf = useStf({
    // The form changes its values in place, while the examples also render as docs.
    defaultValues: () => ({
      variables: structuredClone(example.value?.variables) ?? {},
      headers: { ...options.headers },
    }),
  });
  const engine = stf.dataEngine;
  const isSending = shallowRef(false);
  const response = shallowRef<PlaygroundResponse>();
  const status = shallowRef<ConnectionStatus>("closed");
  const log = shallowRef<LogEntry[]>([]);
  /** Stops the running subscription. */
  let stopSubscription: (() => void) | null = null;
  let restored = false;

  function isSet(name: string) {
    const variables = engine.get(["variables"]);
    return isPlainObject(variables) && variables[name] !== undefined;
  }

  // Setting or unsetting an optional argument, in the form or as JSON, declares or removes its variable.
  const setArguments = computed(() =>
    getSetArguments(operation.value.field, engine.get(["variables"])),
  );
  let syncedArguments = setArguments.value;
  watch(setArguments, (value) => {
    if (syncedArguments === value) return;
    syncedArguments = value;
    query.value = syncOperationVariables(query.value, operation.value.field, isSet, {
      prune: true,
    });
  });

  function load(index: number) {
    const item = operation.value.examples.at(index);
    const variables = structuredClone(item?.variables) ?? {};
    engine.reset({ variables, headers: engine.get(["headers"]) });
    query.value = item?.query ?? "";
    // The example keeps its document.
    syncedArguments = getSetArguments(operation.value.field, variables);
    loaded.value = index;
  }

  function changeUrl(value: string) {
    const origin = getEndpointOrigin(value);
    if (origin !== getEndpointOrigin(url.value)) {
      const stored = origin ? readStored().headers?.[origin] : undefined;
      engine.update(["headers"], { ...(stored ?? options.headers) });
    }

    url.value = value;
  }

  /** The request of the form. Its document declares the variables set, and its headers are stored for the endpoint. */
  function prepare(): PlaygroundRequest {
    const document = syncOperationVariables(query.value, operation.value.field, isSet);
    query.value = document;
    const values = toRequestValues(JSON.stringify(engine.getData()));
    const stored = readStored();
    const origin = getEndpointOrigin(url.value);
    writeStored({
      // The endpoint of subscriptions isn't the one of queries.
      url: operation.value.kind === "subscription" ? stored.url : url.value,
      headers: origin ? { ...stored.headers, [origin]: values.headers } : stored.headers,
    });

    return { url: url.value, query: document, ...values };
  }

  function stop() {
    const current = stopSubscription;
    if (!current) return;
    stopSubscription = null;
    status.value = "closed";
    log.value = addEntry({ type: "stopped" })(log.value);
    current();
  }

  // The subscription ends with the page.
  onBeforeUnmount(stop);

  return {
    stf,
    url,
    changeUrl,
    query,
    setQuery(value) {
      query.value = value;
    },
    loaded,
    example,
    select(index) {
      operation.value.select(index);
      load(index);
    },
    reset() {
      load(operation.value.selected);
    },
    open() {
      if (!restored) {
        restored = true;
        let next = options.url || readStored().url || "";
        if (operation.value.kind === "subscription")
          next = options.subscriptionUrl ?? (next && getSubscriptionUrl(next));
        changeUrl(next);
      }

      // The running subscription keeps its document.
      if (loaded.value !== operation.value.selected && !stopSubscription)
        load(operation.value.selected);
    },
    isSending,
    response,
    clearResponse() {
      response.value = undefined;
    },
    async send() {
      if (isSending.value) return;
      const request = prepare();
      isSending.value = true;
      let result: PlaygroundResult;
      try {
        result = await (options.fetcher ?? executeGraphQL)(request, ctx);
      } catch (e) {
        result = { type: "client_error", message: e instanceof Error ? e.message : String(e) };
      }

      response.value = { id: (response.value?.id ?? 0) + 1, url: request.url, result };
      isSending.value = false;
    },
    status,
    log,
    clearLog() {
      log.value = [];
    },
    subscribe() {
      if (stopSubscription) return;
      const request = prepare();
      // No handler runs after the subscription is stopped.
      function end(entry: Omit<LogEntry, "id" | "time">) {
        stopSubscription = null;
        status.value = "closed";
        log.value = addEntry(entry)(log.value);
      }

      status.value = "connecting";
      stopSubscription = subscribeGraphQL(request, {
        onOpen() {
          status.value = "open";
          log.value = addEntry({ type: "subscribed", data: request.url })(log.value);
        },
        onNext: (result) => {
          log.value = addEntry({ type: "next", data: result })(log.value);
        },
        onError: (error) => end({ type: "error", data: error }),
        onComplete: () => end({ type: "completed" }),
      });
    },
    stop,
  };
}

/** The URL of a subscription by default: `url` with a `ws://` or `wss://` scheme, as the source gives it. */
function getSubscriptionUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href.replace(/^http(s?):/, "ws$1:");
  } catch {
    return url;
  }
}
