// Ported from `packages/asyncapi/src/playground.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import {
  computed,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import { dereference, matches, type JsonSchema } from "@vuesho/api-docs/json-schema";
import { useStf } from "@vuesho/stf";
import { addLogEntry } from "@vuesho/api-docs/ui/components/playground/log";
import { useRenderContext } from "../client/create-page";
import { useChannelMessages, useOperation, useOperationSecurity } from "../client/operation";
import { useServer } from "../client/use-server";
import type { OperationMessage } from "../document/schema";
import { getUrlParts } from "../document/server-url";
import type { ServerObject, WsChannelBinding } from "../types";
import { wsTransport } from "./transports";
import type {
  ConnectTarget,
  ConnectionStatus,
  LogEntry,
  Playground,
  PlaygroundTransport,
  PlaygroundValues,
  TransportConnection,
} from "./types";

interface Session {
  open: boolean;
  connection?: TransportConnection;
}

const addEntry = addLogEntry<LogEntry>;

/** The documented message of data, when exactly one payload matches it. */
function identifyMessage(data: string, messages: OperationMessage[]): OperationMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return;
  }

  let found: OperationMessage | undefined;
  for (const item of messages) {
    const payload = item.payload;
    if (
      !payload ||
      payload.schemaFormat !== undefined ||
      !matches(payload.schema as JsonSchema, value)
    )
      continue;
    // A loose schema matches many messages, so a label would be a guess.
    if (found) return;
    found = item;
  }

  return found;
}

/** A parameter without a value stays as `{name}`. */
function fillParameters(address: string, values: Record<string, string>, encode: boolean): string {
  return address.replace(/\{([^}]+)\}/g, (match, name: string) => {
    const value = values[name];
    if (!value) return match;
    return encode ? encodeURIComponent(value) : value;
  });
}

/** The values of the query inputs that the selected server shows. */
function pickQuery(values: Record<string, unknown>, names: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of names) if (values[name] !== undefined) out[name] = values[name];
  return out;
}

function getConnectionUrl(
  server: ServerObject,
  variables: Record<string, string>,
  address: string,
  parameters: Record<string, string>,
  query: Record<string, unknown>,
): string {
  // Split as the URL shows, and the parameters are filled after.
  const [base, path] = getUrlParts(server, variables, address);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    // An array repeats its key, and an object is JSON.
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item === undefined || item === null || item === "") continue;
      search.append(key, typeof item === "object" ? JSON.stringify(item) : String(item));
    }
  }

  const url = base + fillParameters(path, parameters, true);
  return search.size > 0 ? `${url}?${search}` : url;
}

/**
 * Gives the transport of the protocol of the selected server: from `transports`, from `playground.transports` of the
 * page, then the built-in one of `ws` and `wss`.
 */
export function usePlaygroundTransport(
  transports?: MaybeRefOrGetter<Record<string, PlaygroundTransport> | undefined>,
): Readonly<Ref<PlaygroundTransport | undefined>> {
  const pageTransports = useRenderContext().playground?.transports;
  const { servers, server } = useServer();

  return computed(() => {
    const protocol = server.value ? servers.value[server.value.id]?.protocol : undefined;
    if (!protocol) return;

    return (
      toValue(transports)?.[protocol] ??
      pageTransports?.[protocol] ??
      (protocol === "ws" || protocol === "wss" ? wsTransport : undefined)
    );
  });
}

/**
 * Gives a session on the channel of the operation with its {@link usePlaygroundTransport | transport}, under
 * `<OperationProvider>`.
 */
export function usePlayground({
  transports,
}: {
  transports?: MaybeRefOrGetter<Record<string, PlaygroundTransport> | undefined>;
} = {}): Playground {
  const operation = useOperation();
  const channelMessages = useChannelMessages();
  const security = useOperationSecurity();
  const { servers, server } = useServer();
  const schema = computed(() => (server.value ? servers.value[server.value.id] : undefined));
  const transport = usePlaygroundTransport(transports);
  const wsQuery = computed(() =>
    dereference(
      (
        dereference(dereference(operation.value.channel.bindings)?.ws) as
          | WsChannelBinding
          | undefined
      )?.query,
    ),
  );
  // The values typed for other servers stay in the form, out of the URL.
  const inputs = computed(() => {
    const queryNames = new Set<string>();
    const secretNames = new Set<string>();
    const query = wsQuery.value;
    const protocol = schema.value?.protocol;
    if (
      (protocol === "ws" || protocol === "wss") &&
      typeof query === "object" &&
      query?.properties
    ) {
      for (const name in query.properties) queryNames.add(name);
    }
    for (const { scheme } of [...security.value.server, ...security.value.operation]) {
      if (scheme.type === "httpApiKey" && scheme.in === "query" && scheme.name) {
        queryNames.add(scheme.name);
        secretNames.add(scheme.name);
      }
    }
    return { queryNames, secretNames };
  });
  const stf = useStf({
    defaultValues: (): PlaygroundValues => {
      const out: PlaygroundValues = { parameters: {}, query: {}, auth: {} };
      for (const { name, parameter } of operation.value.parameters) {
        const value = parameter.default ?? parameter.examples?.[0] ?? parameter.enum?.[0];
        if (value !== undefined) out.parameters[name] = value;
      }

      // The required values of the query start from their defaults.
      const query = wsQuery.value;
      if (typeof query === "object" && query?.properties) {
        for (const name of query.required ?? []) {
          const property = dereference(query.properties[name]);
          const value: unknown = typeof property === "object" ? property?.default : undefined;
          if (value === undefined) continue;
          // A copy, without the magic proxy.
          out.query[name] = typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value;
        }
      }

      return out;
    },
  });
  const engine = stf.dataEngine;
  const status = shallowRef<ConnectionStatus>("closed");
  const canSend = shallowRef(false);
  const log = shallowRef<LogEntry[]>([]);
  let current: Session | null = null;

  /** The URL of the values, which shows with its secrets masked, unless `secret`. */
  function getUrl(values: PlaygroundValues, secret = false): string | undefined {
    const selected = server.value;
    if (!schema.value || !transport.value || !selected) return;
    const { queryNames, secretNames } = inputs.value;
    const query = pickQuery(values.query, queryNames);
    if (!secret) for (const name of secretNames) if (query[name]) query[name] = "********";

    return getConnectionUrl(
      schema.value,
      selected.variables,
      operation.value.channel.address ?? "",
      values.parameters,
      query,
    );
  }
  // `get([])` reads the form through its reactive values, so the URL follows nested edits too.
  const url = computed(() => getUrl(engine.get([]) as PlaygroundValues));

  function disconnect() {
    const session = current;
    if (!session) return;
    // The session ends now, and the events of the closing connection are ignored.
    current = null;
    status.value = "closed";
    if (session.open) log.value = addEntry({ type: "closed" })(log.value);
    session.connection?.close();
  }

  function send(data: string | ArrayBuffer, message?: OperationMessage) {
    const session = current;
    if (!session?.open || !session.connection?.send) return;
    session.connection.send(data);
    log.value = addEntry(
      typeof data === "string"
        ? { type: "sent", data, message }
        : { type: "sent", binary: data, message },
    )(log.value);
  }

  // A session belongs to its URL, so it ends when the URL changes, and with the page.
  watch(url, disconnect);
  onScopeDispose(disconnect);

  return {
    stf,
    transport,
    url,
    status,
    connect() {
      const selected = schema.value;
      const connector = transport.value;
      if (!selected || !connector || !url.value || current) return;
      const values = engine.getData() as PlaygroundValues;
      const { queryNames } = inputs.value;
      const auth: ConnectTarget["auth"] = [];
      const added = new Set<string>();
      for (const { id, scheme } of [...security.value.server, ...security.value.operation]) {
        const value = values.auth[id];
        // The server and the operation can share schemes.
        if (!value || added.has(id) || !connector.auth?.(scheme)) continue;
        added.add(id);
        auth.push({
          scheme,
          value: typeof value === "string" ? value : { username: "", password: "", ...value },
        });
      }

      const session: Session = { open: false };
      const shown = url.value;
      function end(entry: Omit<LogEntry, "id" | "time">) {
        if (current !== session) return;
        current = null;
        status.value = "closed";
        log.value = addEntry(entry)(log.value);
      }

      current = session;
      status.value = "connecting";
      try {
        session.connection = connector.connect(
          {
            url: getUrl(values, true)!,
            server: selected,
            address: fillParameters(
              operation.value.channel.address ?? "",
              values.parameters,
              false,
            ),
            query: pickQuery(values.query, queryNames),
            auth,
          },
          {
            open() {
              if (current !== session) return;
              session.open = true;
              status.value = "open";
              log.value = addEntry({ type: "opened", data: shown })(log.value);
            },
            message(data) {
              if (current !== session) return;
              log.value = addEntry(
                typeof data === "string"
                  ? {
                      type: "received",
                      data,
                      message: identifyMessage(data, channelMessages.value.incoming),
                    }
                  : { type: "received", binary: data },
              )(log.value);
            },
            // A close before it opens is a failure to connect.
            close: (code, reason) =>
              end(session.open ? { type: "closed", code, data: reason } : { type: "error", code }),
            error(message) {
              end({ type: "error", data: message });
              session.connection?.close();
            },
          },
        );
        // A transport can end the session before it returns the connection.
        if (current === session) canSend.value = session.connection.send !== undefined;
        else session.connection.close();
      } catch (e) {
        end({ type: "error", data: e instanceof Error ? e.message : String(e) });
      }
    },
    disconnect,
    send: computed(() => (status.value === "open" && canSend.value ? send : undefined)),
    log,
    clearLog() {
      log.value = [];
    },
  };
}
