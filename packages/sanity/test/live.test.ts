// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h } from "vue";
import { createTestState } from "@vuesho/testing/state";
import { follow, listen } from "../src/theme/listen";
import { LIVE_COOKIE, LIVE_DATA } from "../src/live";
import SanityLive from "../src/theme/SanityLive";

/** An `EventSource` of the browser, whose events the test sends. */
class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  closed = false;
  readyState = 0;
  constructor(readonly url: string) {
    super();
    FakeEventSource.opened.push(this);
  }
  send(type: string, message?: { data?: unknown; id?: string }) {
    this.dispatchEvent(
      message
        ? new MessageEvent(type, { data: JSON.stringify(message.data), lastEventId: message.id })
        : new Event(type),
    );
  }
  close() {
    this.closed = true;
  }
}

vi.stubGlobal("EventSource", FakeEventSource);
afterEach(() => {
  FakeEventSource.opened = [];
  document.cookie = `${LIVE_COOKIE}=; Max-Age=0`;
});

const EVENTS = "https://abc123.api.sanity.io/v2025-02-19/data/live/events/production";

/** A `fetch()` of the route of the live updates, which answers with `status` and records each event posted to it. */
function fakeRoute(status: () => number) {
  const posted: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/sanity/live");
    posted.push(JSON.parse(String(init.body)));
    return new Response(null, { status: status() });
  });
  return posted;
}

test("a page in a preview loads itself again on each change, one load at a time, and once more after the stream opens again", async () => {
  let loads = 0;
  let finish!: () => void;
  const refresh = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        loads++;
        finish = resolve;
      }),
  );
  const stop = listen("/api/sanity/live", refresh);
  const [source] = FakeEventSource.opened;
  expect(source!.url).toBe("/api/sanity/live");

  source!.send("open");
  expect(loads).toBe(0);
  source!.send("change");
  source!.send("change");
  source!.send("change");
  expect(loads).toBe(1);
  // The changes during a load give one more load once it ends.
  finish();
  await vi.waitFor(() => expect(loads).toBe(2));
  finish();
  await new Promise((resolve) => setTimeout(resolve));
  expect(loads).toBe(2);

  // A stream opened again may have missed a change.
  source!.send("open");
  expect(loads).toBe(3);
  finish();
  stop();
  expect(source!.closed).toBe(true);
});

test("a published page follows the stream of Sanity, posts each event to the server, and loads again when the server answers `200`", async () => {
  let status = 200;
  const posted = fakeRoute(() => status);
  const refresh = vi.fn(async () => {});
  const stop = follow([EVENTS], "/api/sanity/live", refresh);
  const [source] = FakeEventSource.opened;
  expect(source!.url).toBe(EVENTS);

  source!.send("welcome", { data: {} });
  source!.send("message", { data: { tags: ["s1:doc-install"] }, id: "event-1" });
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(posted).toEqual([{ tags: ["s1:doc-install"] }]);

  // A change of a document that no page of the site shows.
  status = 204;
  source!.send("message", { data: { tags: ["s1:doc-settings"] }, id: "event-2" });
  await vi.waitFor(() => expect(posted).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve));
  expect(refresh).toHaveBeenCalledOnce();

  // A `restart`, after which the stream can't give the events the page missed, loads the page without a post.
  status = 200;
  source!.send("restart", { data: {}, id: "event-3" });
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(posted).toHaveLength(2);
  stop();
  expect(source!.closed).toBe(true);
});

test("a published page loads itself again every 30 seconds once Sanity refuses its stream, until Sanity welcomes it again", async () => {
  vi.useFakeTimers();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const refresh = vi.fn(async () => {});
    const stop = follow([EVENTS], "/api/sanity/live", refresh);
    const [source] = FakeEventSource.opened;

    // Sanity refuses more connections of the project, and `EventSource` keeps trying to open the stream again.
    source!.send("goaway", { data: { reason: "connection limit reached" }, id: "event-1" });
    expect(source!.closed).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'Sanity refused the stream of the live updates ({"reason":"connection limit reached"}), so the page loads itself again every 30 seconds.',
    );
    await vi.advanceTimersByTimeAsync(29_999);
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledOnce();
    // Another `goaway` while the page loads itself again changes nothing.
    source!.send("goaway", { data: { reason: "connection limit reached" }, id: "event-2" });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(refresh).toHaveBeenCalledTimes(2);

    source!.send("welcome", { data: {} });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);

    // Closing the page stops the loads too.
    source!.send("goaway", { data: { reason: "connection limit reached" }, id: "event-3" });
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(source!.closed).toBe(true);
  } finally {
    warn.mockRestore();
    vi.useRealTimers();
  }
});

test("a stream that Sanity refuses, like for an origin outside the CORS origins of the project, tells how to fix it", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    follow([EVENTS], "/api/sanity/live", async () => {});
    const [source] = FakeEventSource.opened;
    // A network error, after which `EventSource` opens the stream again, isn't one.
    source!.send("error");
    expect(error).not.toHaveBeenCalled();
    source!.readyState = FakeEventSource.CLOSED;
    source!.send("error");
    expect(error).toHaveBeenCalledWith(
      `The page can't follow the changes of Sanity at ${EVENTS}: add the origin of the site to the CORS origins of the project.`,
    );
  } finally {
    error.mockRestore();
  }
});

test("only the pages of a reader in a preview open the stream of the server, and the others follow the stream of Sanity with `live`", async () => {
  fakeRoute(() => 200);
  const mount = async (events?: string[]) => {
    const { router, provide } = await createTestState({ data: { [LIVE_DATA]: { events } } });
    const refresh = vi.spyOn(router, "refresh").mockResolvedValue();
    const app = createApp({ render: () => h(SanityLive) });
    provide(app);
    app.mount(document.createElement("div"));
    return { app, refresh };
  };
  // A page that follows no stream returns from its mount before it loads the module of the streams.
  const reader = await mount();
  expect(FakeEventSource.opened).toEqual([]);
  reader.app.unmount();

  const published = await mount([EVENTS]);
  await vi.waitFor(() => expect(FakeEventSource.opened).toHaveLength(1));
  expect(FakeEventSource.opened[0]!.url).toBe(EVENTS);
  published.app.unmount();
  expect(FakeEventSource.opened[0]!.closed).toBe(true);
  FakeEventSource.opened = [];

  document.cookie = `${LIVE_COOKIE}=1`;
  const editor = await mount([EVENTS]);
  await vi.waitFor(() => expect(FakeEventSource.opened).toHaveLength(1));
  expect(FakeEventSource.opened[0]!.url).toBe("/api/sanity/live");
  FakeEventSource.opened[0]!.send("change");
  expect(editor.refresh).toHaveBeenCalledOnce();
  editor.app.unmount();
  expect(FakeEventSource.opened[0]!.closed).toBe(true);
});
