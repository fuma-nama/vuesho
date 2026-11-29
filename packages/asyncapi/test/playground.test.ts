// A port of `test/playground.test.tsx` of Fumadocs. The composables are probed in an operation that a page renders on
// the server, with the page as `createAsyncAPIRenderer()` creates it.
import { afterEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h, watch } from "vue";
import { Schema } from "@vuesho/api-docs/ui/components/schema";
import { createAsyncAPIRenderer, OperationProvider } from "../src/client";
import {
  sseTransport,
  usePlayground,
  type ConnectTarget,
  type Playground,
  type PlaygroundTransport,
  type TransportEvents,
} from "../src/playground";
import type { AsyncAPIObject, ServerObject } from "../src/types";
import { wsTransport } from "../src/playground/transports";
import { parseBinary, toHex } from "../src/ui/playground/messages";
import { renderPage } from "./render";

describe("binary messages", () => {
  const hello = [0x48, 0x65, 0x6c, 0x6c, 0x6f];

  test("hex", () => {
    expect([...new Uint8Array(parseBinary("48 65 6c\n6C 6f", "hex")!)]).toEqual(hello);
    expect(parseBinary("486", "hex")).toBeUndefined();
    expect(parseBinary("4g", "hex")).toBeUndefined();
  });

  test("base64", () => {
    expect([...new Uint8Array(parseBinary("SGVs bG8=", "base64")!)]).toEqual(hello);
    expect(parseBinary("SGVsbG8*", "base64")).toBeUndefined();
  });

  test("hex preview", () => {
    expect(toHex(new Uint8Array(hello).buffer)).toBe("48 65 6c 6c 6f");
    expect(toHex(new Uint8Array(100).buffer)).toBe(`${"00 ".repeat(64)}…`);
  });
});

/** Renders a page of `document` on the server, with a probe of `usePlayground()` as its operation. */
async function probe(
  document: AsyncAPIObject,
  operation: string,
  {
    page,
    hook,
  }: { page?: Record<string, PlaygroundTransport>; hook?: Record<string, PlaygroundTransport> },
): Promise<Playground> {
  let out: Playground | undefined;
  const Probe = defineComponent({
    setup() {
      out = usePlayground({ transports: hook });
      return () => null;
    },
  });
  // It takes the props that a page passes to the operation component it replaces.
  const Operation = defineComponent({
    props: {
      id: { type: String, required: true },
      anchor: String,
      showTitle: Boolean,
      showDescription: Boolean,
    },
    setup: (props) => () => h(OperationProvider, { id: props.id }, () => h(Probe)),
  });
  const Page = createAsyncAPIRenderer({
    components: { SchemaUI: Schema, Operation },
    playground: { transports: page },
  });

  const action = document.operations![operation]!;
  await renderPage(
    Page,
    {
      document: "test",
      operations: [{ id: operation, action: (action as { action: "send" | "receive" }).action }],
    },
    document,
  );
  return out!;
}

describe("transports", () => {
  const custom: PlaygroundTransport = { connect: () => ({ close() {} }) };
  type Transports = Record<string, PlaygroundTransport>;

  async function render(
    server: ServerObject,
    { page, hook, bindings }: { page?: Transports; hook?: Transports; bindings?: object },
  ) {
    const document = {
      asyncapi: "3.0.0",
      info: { title: "Test", version: "1.0.0" },
      servers: { main: server },
      channels: { events: { address: "/events", bindings } },
      operations: { onEvent: { action: "send", channel: { $ref: "#/channels/events" } } },
    } as unknown as AsyncAPIObject;
    const out = await probe(document, "onEvent", { page, hook });
    return { transport: out.transport.value, url: out.url.value };
  }

  test("WebSocket servers are built in", async () => {
    const playground = await render({ host: "example.com", protocol: "wss" }, {});

    expect(playground.transport?.connect).toBeTypeOf("function");
    expect(playground.url).toBe("wss://example.com/events");
  });

  test("other protocols need a transport", async () => {
    const server: ServerObject = { host: "example.com", protocol: "https" };

    expect(await render(server, {})).toEqual({ transport: undefined, url: undefined });
    expect(await render(server, { page: { https: sseTransport } })).toEqual({
      transport: sseTransport,
      url: "https://example.com/events",
    });
  });

  test("the query has only the inputs of the server", async () => {
    const bindings = {
      ws: {
        query: {
          type: "object",
          required: ["token"],
          properties: { token: { type: "string", default: "abc" } },
        },
      },
    };

    expect((await render({ host: "example.com", protocol: "wss" }, { bindings })).url).toBe(
      "wss://example.com/events?token=abc",
    );
    expect(
      (
        await render(
          { host: "example.com", protocol: "https" },
          { bindings, page: { https: sseTransport } },
        )
      ).url,
    ).toBe("https://example.com/events");
  });

  test("the transports of the composable, then the ones of the page, come first", async () => {
    const server: ServerObject = { host: "example.com", protocol: "wss" };

    expect((await render(server, { page: { wss: custom } })).transport).toBe(custom);
    expect(
      (await render(server, { page: { wss: sseTransport }, hook: { wss: custom } })).transport,
    ).toBe(custom);
  });
});

test("a session logs the messages it sends and receives, with the documented message a payload matches", async () => {
  let events: TransportEvents | undefined;
  const targets: ConnectTarget[] = [];
  const sent: unknown[] = [];
  let closed = false;
  const transport: PlaygroundTransport = {
    connect(target, on) {
      targets.push(target);
      events = on;
      return { send: (data) => sent.push(data), close: () => (closed = true) };
    },
  };
  const text = { type: "object", required: ["text"], properties: { text: { type: "string" } } };
  const document = {
    asyncapi: "3.0.0",
    info: { title: "Chat", version: "1.0.0" },
    servers: { main: { host: "example.com", protocol: "wss" } },
    channels: {
      room: {
        address: "/rooms/{roomId}",
        parameters: { roomId: { default: "general" } },
        messages: {
          said: { name: "said", payload: text },
          joined: { name: "joined", payload: { type: "object", required: ["user"] } },
        },
      },
    },
    operations: {
      say: {
        action: "receive",
        channel: { $ref: "#/channels/room" },
        messages: [{ $ref: "#/channels/room/messages/said" }],
      },
      onJoined: {
        action: "send",
        channel: { $ref: "#/channels/room" },
        messages: [{ $ref: "#/channels/room/messages/joined" }],
      },
    },
  } as unknown as AsyncAPIObject;
  const playground = await probe(document, "say", { page: { wss: transport } });

  expect(playground.url.value).toBe("wss://example.com/rooms/general");
  playground.connect();
  expect(playground.status.value).toBe("connecting");
  expect(targets[0]).toMatchObject({
    url: "wss://example.com/rooms/general",
    address: "/rooms/general",
  });
  // A connection sends nothing until it is open.
  expect(playground.send.value).toBeUndefined();

  events!.open();
  expect(playground.status.value).toBe("open");
  playground.send.value!('{"text":"hi"}');
  expect(sent).toEqual(['{"text":"hi"}']);
  // A received payload is the message of another operation on the channel, which readers receive.
  events!.message('{"user":"ada"}');
  events!.message("ping");
  expect(playground.log.value.map(({ type, data, message }) => [type, data, message?.id])).toEqual([
    ["opened", "wss://example.com/rooms/general", undefined],
    ["sent", '{"text":"hi"}', undefined],
    ["received", '{"user":"ada"}', "joined"],
    ["received", "ping", undefined],
  ]);

  playground.disconnect();
  expect(closed).toBe(true);
  expect(playground.status.value).toBe("closed");
  expect(playground.log.value.at(-1)?.type).toBe("closed");
  // The events of a connection that ended are ignored.
  events!.message("late");
  expect(playground.log.value.at(-1)?.type).toBe("closed");
});

test("the URL follows the edits of the form, nested ones too, with the secrets of its query masked", async () => {
  const document = {
    asyncapi: "3.0.0",
    info: { title: "Test", version: "1.0.0" },
    servers: {
      main: {
        host: "example.com",
        protocol: "wss",
        security: [{ type: "httpApiKey", in: "query", name: "token" }],
      },
    },
    channels: {
      room: {
        address: "/rooms/{roomId}",
        parameters: { roomId: { default: "general" } },
        bindings: { ws: { query: { type: "object", properties: { filter: { type: "object" } } } } },
      },
    },
    operations: { onEvent: { action: "send", channel: { $ref: "#/channels/room" } } },
  } as unknown as AsyncAPIObject;
  const playground = await probe(document, "onEvent", {});
  // A watcher sees an edit only when the URL reads the field through the reactive values of the form.
  const urls: (string | undefined)[] = [];
  watch(playground.url, (url) => urls.push(url), { flush: "sync" });
  const engine = playground.stf.dataEngine;
  engine.update(["parameters", "roomId"], "random");
  engine.update(["query", "filter"], { kind: "news" });
  engine.update(["query", "filter", "kind"], "sports");
  engine.update(["query", "token"], "secret");

  const filter = (kind: string) => encodeURIComponent(JSON.stringify({ kind }));
  expect(urls).toEqual([
    "wss://example.com/rooms/random",
    `wss://example.com/rooms/random?filter=${filter("news")}`,
    `wss://example.com/rooms/random?filter=${filter("sports")}`,
    `wss://example.com/rooms/random?filter=${filter("sports")}&token=********`,
  ]);
});

test("the WebSocket transport reports the events of its socket, and closes it normally", () => {
  const sockets: FakeSocket[] = [];
  class FakeSocket {
    binaryType = "blob";
    sent: unknown[] = [];
    closed?: number;
    onopen?: () => void;
    onmessage?: (event: { data: unknown }) => void;
    onclose?: (event: { code: number; reason: string }) => void;
    constructor(readonly url: string) {
      sockets.push(this);
    }
    send(data: unknown) {
      this.sent.push(data);
    }
    close(code: number) {
      this.closed = code;
    }
  }
  vi.stubGlobal("WebSocket", FakeSocket);
  try {
    const events: unknown[][] = [];
    const connection = wsTransport.connect({ url: "wss://example.com/events" } as ConnectTarget, {
      open: () => events.push(["open"]),
      message: (data) => events.push(["message", data]),
      close: (code, reason) => events.push(["close", code, reason]),
      error: (message) => events.push(["error", message]),
    });
    const [socket] = sockets;
    // Binary messages arrive as an `ArrayBuffer`, which the log shows in hex.
    expect(socket).toMatchObject({ url: "wss://example.com/events", binaryType: "arraybuffer" });
    socket!.onopen!();
    socket!.onmessage!({ data: "hi" });
    connection.send!("hello");
    connection.close();
    socket!.onclose!({ code: 1000, reason: "bye" });

    expect(socket!.sent).toEqual(["hello"]);
    expect(socket!.closed).toBe(1000);
    expect(events).toEqual([["open"], ["message", "hi"], ["close", 1000, "bye"]]);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("sseTransport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A response that streams `chunks`, and stays open without `end`. */
  function mockFetch(chunks: string[], end = true) {
    const fetch = vi.fn((_url: string, init: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          if (end) controller.close();
          init.signal!.addEventListener("abort", () => controller.error(init.signal!.reason));
        },
      });

      return Promise.resolve(
        new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
      );
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  function connect(target: Partial<ConnectTarget>) {
    const events: unknown[][] = [];
    const connection = sseTransport.connect(
      { url: "https://example.com/events", auth: [], ...target } as ConnectTarget,
      {
        open: () => events.push(["open"]),
        message: (data) => events.push(["message", data]),
        close: () => events.push(["close"]),
        error: (message) => events.push(["error", message]),
      },
    );

    return {
      connection,
      events,
      settled: () => vi.waitFor(() => expect(events.at(-1)?.[0]).toMatch(/close|error/)),
    };
  }

  test("receives events until the stream ends", async () => {
    const fetch = mockFetch([
      'data: {"id":1}\n\n: ping\n\nevent: update\ndata: a\r',
      "\ndata: b\r\n\r\n",
    ]);
    const { events, settled } = connect({});
    await settled();

    expect(fetch.mock.calls[0]![0]).toBe("https://example.com/events");
    expect(new Headers(fetch.mock.calls[0]![1].headers).get("Accept")).toBe("text/event-stream");
    expect(events).toEqual([["open"], ["message", '{"id":1}'], ["message", "a\nb"], ["close"]]);
  });

  test("sends API keys and HTTP auth as headers", () => {
    function headersOf(auth: ConnectTarget["auth"]) {
      const fetch = mockFetch([]);
      connect({ auth });
      return new Headers(fetch.mock.calls[0]![1].headers);
    }
    const headers = headersOf([
      { scheme: { type: "httpApiKey", in: "header", name: "X-API-Key" }, value: "key" },
      { scheme: { type: "http", scheme: "basic" }, value: { username: "user", password: "pass" } },
    ]);

    expect(headers.get("X-API-Key")).toBe("key");
    expect(headers.get("Authorization")).toBe(`Basic ${btoa("user:pass")}`);
    expect(
      headersOf([{ scheme: { type: "http", scheme: "bearer" }, value: "token" }]).get(
        "Authorization",
      ),
    ).toBe("Bearer token");
    expect(sseTransport.auth!({ type: "httpApiKey", in: "cookie", name: "key" })).toBe(false);
    expect(sseTransport.auth!({ type: "http", scheme: "digest" })).toBe(false);
    expect(sseTransport.auth!({ type: "userPassword" })).toBe(false);
  });

  test("close aborts the request", async () => {
    const fetch = mockFetch(["data: 1\n\n"], false);
    const { connection, events } = connect({});
    await vi.waitFor(() => expect(events).toEqual([["open"], ["message", "1"]]));
    connection.close();

    expect(fetch.mock.calls[0]![1].signal!.aborted).toBe(true);
  });

  test("failed responses are errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("", { status: 401, statusText: "Unauthorized" }))),
    );
    const { events, settled } = connect({});
    await settled();

    expect(events).toEqual([["error", "401 Unauthorized"]]);
  });

  test("network errors close the connection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const { events, settled } = connect({});
    await settled();

    expect(events).toEqual([["close"]]);
  });
});
