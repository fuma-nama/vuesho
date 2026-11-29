// Copied from `packages/asyncapi/src/playground.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { EventSourceParserStream } from "eventsource-parser/stream";
import type { PlaygroundTransport } from "./types";

export const wsTransport: PlaygroundTransport = {
  connect({ url }, events) {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    socket.onopen = events.open;
    socket.onmessage = (event: MessageEvent<string | ArrayBuffer>) => events.message(event.data);
    // An error is followed by the close, and browsers tell nothing more about it.
    socket.onclose = (event) => events.close(event.code, event.reason);

    return {
      send: (data) => socket.send(data),
      close: () => socket.close(1000),
    };
  },
};

/**
 * Receives Server-Sent Events of `http` and `https` servers with `fetch`, whose headers carry API keys and HTTP auth,
 * which `EventSource` can't send.
 */
export const sseTransport: PlaygroundTransport = {
  auth: (scheme) =>
    scheme.type === "httpApiKey"
      ? scheme.in === "header"
      : scheme.type === "http" && /^(?:basic|bearer)$/i.test(scheme.scheme ?? ""),
  connect({ url, auth }, events) {
    const headers = new Headers({ Accept: "text/event-stream" });
    for (const { scheme, value } of auth) {
      if (typeof value === "object")
        headers.set("Authorization", `Basic ${btoa(`${value.username}:${value.password}`)}`);
      else if (scheme.type === "http") headers.set("Authorization", `Bearer ${value}`);
      else headers.set(scheme.name!, value);
    }

    const controller = new AbortController();
    fetch(url, { headers, signal: controller.signal })
      .then(async (res) => {
        if (!res.ok || !res.body) return events.error(`${res.status} ${res.statusText}`);
        events.open();
        await res.body
          .pipeThrough(new TextDecoderStream())
          .pipeThrough(new EventSourceParserStream())
          .pipeTo(new WritableStream({ write: (event) => events.message(event.data) }));
        events.close();
      })
      // It couldn't connect, or the stream broke.
      .catch(() => events.close());

    return { close: () => controller.abort() };
  },
};
