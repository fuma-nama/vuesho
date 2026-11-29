import { describe, expect, test } from "vitest";
import { stepCountIs, tool } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { createSite, getSiteContext, llmsPlugin, type Plugin, type Site } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { chatPlugin } from "@vuesho/ai/chat";
import translationKeys from "../src/.translations/keys.json";
import packs from "../src/.translations/packs.json";
import { createFetchHandler } from "vuesho/server";

// The route of the chat, answered by the AI SDK's mock model: no test calls a real model.

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
/** a part of the stream of a model, `LanguageModelV4StreamPart` of `@ai-sdk/provider` */
type StreamPart = { type: string } & Record<string, unknown>;
const finish = (reason: string): StreamPart => ({
  type: "finish",
  usage,
  finishReason: { unified: reason, raw: reason },
});
const text = (value: string): StreamPart[] => [
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta: value },
  { type: "text-end", id: "t" },
  finish("stop"),
];
const toolCall = (toolName: string, input: object): StreamPart[] => [
  { type: "tool-call", toolCallId: "call", toolName, input: JSON.stringify(input) },
  finish("tool-calls"),
];

/** a mock model that streams `steps`, one per call, and keeps the calls */
function mockModel(...steps: StreamPart[][]) {
  return new MockLanguageModelV4({
    doStream: steps.map((chunks) => ({ stream: convertArrayToReadableStream(chunks) as never })),
  });
}

/** The server of a site, which a test requests as a browser does. */
function serve(app: Site) {
  const fetch = createFetchHandler({ site: app });
  return (path: string, init?: RequestInit) => fetch(new Request(`http://localhost${path}`, init));
}

const content: Plugin = {
  name: "content",
  getPageText: (page) => (page.url.endsWith("/install") ? "Run the installer." : "Other text."),
};

function site(options: Parameters<typeof chatPlugin>[0], i18n = false) {
  const app = createSite(
    {
      files: [
        { type: "page", path: "index.md", data: { title: "Home" } },
        { type: "page", path: "install.md", data: { title: "Install" } },
        { type: "page", path: "install.cn.md", data: { title: "安装" } },
      ] as never,
    },
    i18n ? { i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }) } : {},
  ).plugins(content, llmsPlugin(), chatPlugin(options));
  return serve(app);
}

const question = (text: string, lang?: string) => ({
  id: "1",
  role: "user",
  parts: [
    { type: "data-client", data: { location: "http://localhost/", title: "Home", lang } },
    { type: "text", text },
  ],
});

/** the chunks of the stream of UI messages the route answers with */
async function chunks(response: Response) {
  expect(response.status).toBe(200);
  return (await response.text())
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice("data: ".length)));
}

const post = (get: ReturnType<typeof site>, messages: unknown, init: RequestInit = {}) =>
  get("/_ai/chat", { method: "POST", body: JSON.stringify({ messages }), ...init });

describe("the route", () => {
  test.each([
    ["system messages", { role: "system", parts: [{ type: "text", text: "x" }] }],
    [
      "files the server would download",
      { role: "user", parts: [{ type: "file", url: "https://a.b" }] },
    ],
    ["messages without parts", { role: "user" }],
    [
      "parts of an unknown tool",
      { role: "assistant", parts: [{ type: "tool-delete", toolCallId: "a" }] },
    ],
    [
      "client data of another shape",
      { id: "1", role: "user", parts: [{ type: "data-client", data: 1 }] },
    ],
  ])("refuses %s", async (_, message) => {
    const model = mockModel(text("never"));
    const response = await post(site({ model }), [message]);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("invalid messages");
    expect(model.doStreamCalls).toHaveLength(0);
  });

  test("refuses a body without messages", async () => {
    const get = site({ model: mockModel() });
    expect((await get("/_ai/chat", { method: "POST", body: "{" })).status).toBe(400);
  });

  test("streams the answer, with the instructions and the client context", async () => {
    const model = mockModel(text("Hello!"));
    const get = site({ model });
    const out = await chunks(await post(get, [question("Hi")]));
    expect(out.filter((chunk) => chunk.type === "text-delta").map((chunk) => chunk.delta)).toEqual([
      "Hello!",
    ]);
    const [call] = model.doStreamCalls;
    expect(call!.prompt[0]).toMatchObject({ role: "system" });
    expect(JSON.stringify(call!.prompt[0])).toContain("documentation site");
    expect(JSON.stringify(call!.prompt[1])).toContain("[Client Context:");
    expect(call!.tools?.map((tool) => tool.name)).toEqual(["search", "get_page"]);

    const own = mockModel(text("Hello!"));
    await chunks(await post(site({ model: own, instructions: "Be brief." }), [question("Hi")]));
    expect(own.doStreamCalls[0]!.prompt[0]).toEqual({ role: "system", content: "Be brief." });
  });

  test("the `search` tool searches in the language of the page asked from", async () => {
    const model = mockModel(toolCall("search", { query: "安装" }), text("Found it."));
    const out = await chunks(await post(site({ model }, true), [question("安装?", "cn")]));
    const output = out.find((chunk) => chunk.type === "tool-output-available");
    expect(output.output).toEqual([
      { id: "/cn/install", doc: { url: "/cn/install", title: "安装" } },
    ]);

    // a language the site doesn't have is the default one
    const other = mockModel(toolCall("search", { query: "install" }), text("Found it."));
    const results = await chunks(await post(site({ model: other }, true), [question("?", "fr")]));
    expect(results.find((chunk) => chunk.type === "tool-output-available").output).toEqual([
      { id: "/en/install", doc: { url: "/en/install", title: "Install" } },
    ]);
  });

  test("the `get_page` tool reads a page, and fails for another", async () => {
    const model = mockModel(toolCall("get_page", { url: "/install" }), text("Done."));
    const out = await chunks(await post(site({ model }), [question("Read it")]));
    expect(out.find((chunk) => chunk.type === "tool-output-available").output).toBe(
      "# Install\n\nRun the installer.",
    );

    const missing = mockModel(toolCall("get_page", { url: "/missing" }), text("Done."));
    const failed = await chunks(await post(site({ model: missing }), [question("Read it")]));
    expect(failed.find((chunk) => chunk.type === "tool-output-error")).toEqual({
      type: "tool-output-error",
      toolCallId: "call",
      errorText: "Error: page not found: /missing",
    });
    // and the model reads the error in its next step
    expect(missing.doStreamCalls[1]!.prompt.at(-1)).toEqual({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "call",
          toolName: "get_page",
          output: { type: "error-text", value: "Error: page not found: /missing" },
          providerOptions: undefined,
        },
      ],
      providerOptions: undefined,
    });
  });

  test("`stopWhen` ends the steps of the model, after 5 by default", async () => {
    const calls = (n: number) =>
      Array.from({ length: n }, () => toolCall("get_page", { url: "/install" }));
    const model = mockModel(...calls(6), text("Done."));
    await chunks(await post(site({ model }), [question("Read it")]));
    expect(model.doStreamCalls).toHaveLength(5);

    const once = mockModel(...calls(2), text("Done."));
    await chunks(
      await post(site({ model: once, stopWhen: stepCountIs(1) }), [question("Read it")]),
    );
    expect(once.doStreamCalls).toHaveLength(1);
  });

  test("the tools read the pages of `filter` and the documents of `getDocument`", async () => {
    const options = {
      filter: ({ path }: { path: string }) => path === "/install",
      getDocument: (document: { title: string; content: string }) => ({
        ...document,
        content: `${document.content}\n\nkeywords: setup`,
      }),
    };
    const model = mockModel(toolCall("search", { query: "setup" }), text("Found it."));
    const out = await chunks(await post(site({ model, ...options }), [question("Setup?")]));
    expect(out.find((chunk) => chunk.type === "tool-output-available").output).toEqual([
      { id: "/install", doc: { url: "/install", title: "Install" } },
    ]);

    const read = mockModel(toolCall("get_page", { url: "/install" }), text("Done."));
    const page = await chunks(await post(site({ model: read, ...options }), [question("Read")]));
    expect(page.find((chunk) => chunk.type === "tool-output-available").output).toBe(
      "# Install\n\nRun the installer.\n\nkeywords: setup",
    );

    const home = mockModel(toolCall("get_page", { url: "/" }), text("Done."));
    const left = await chunks(await post(site({ model: home, ...options }), [question("Read")]));
    expect(left.find((chunk) => chunk.type === "tool-output-error").errorText).toBe(
      "Error: page not found: /",
    );
  });

  test("the tools of the site join the built-in ones, and their parts are accepted", async () => {
    const model = mockModel(text("ok"));
    const ping = tool({
      description: "Ping",
      inputSchema: z.object({}),
      execute: async () => "pong",
    });
    const get = site({ model, tools: { ping } });
    const answered = {
      id: "2",
      role: "assistant",
      parts: [
        {
          type: "tool-ping",
          toolCallId: "a",
          state: "output-available",
          input: {},
          output: "pong",
        },
      ],
    };
    await chunks(await post(get, [question("Ping"), answered, question("Again")]));
    expect(model.doStreamCalls[0]!.tools?.map((tool) => tool.name)).toEqual([
      "search",
      "get_page",
      "ping",
    ]);
  });

  test("a tool without `execute`, which a provider answers on its side, leaves no call the next question fails on", async () => {
    // Like the `provideLinks` tool of Inkeep, whose model gives the links as the input of the call.
    const provideLinks = tool({ inputSchema: z.object({ links: z.array(z.string()) }) });
    const model = mockModel(text("ok"));
    const get = site({ model, tools: { provideLinks } });
    const answered = {
      id: "2",
      role: "assistant",
      parts: [
        { type: "text", text: "See the install page." },
        {
          type: "tool-provideLinks",
          toolCallId: "a",
          state: "input-available",
          input: { links: ["/install"] },
        },
      ],
    };
    await chunks(await post(get, [question("Install?"), answered, question("And then?")]));
    const prompt = JSON.stringify(model.doStreamCalls[0]!.prompt);
    expect(prompt).toContain("See the install page.");
    expect(prompt).not.toContain("provideLinks");
  });

  test("an aborted request aborts the model and ends the stream", async () => {
    // a model that streams a first chunk, then waits for its signal
    let signal: AbortSignal | undefined;
    const model = new MockLanguageModelV4({
      async doStream(options) {
        signal = options.abortSignal;
        const stream = new ReadableStream<StreamPart>({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "t" });
            controller.enqueue({ type: "text-delta", id: "t", delta: "Hel" });
            signal!.addEventListener("abort", () => controller.error(signal!.reason));
          },
        });
        return { stream: stream as never };
      },
    });
    const controller = new AbortController();
    const response = await post(site({ model }), [question("Hi")], { signal: controller.signal });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let read = "";
    while (!read.includes('"delta":"Hel"')) {
      const { done, value } = await reader.read();
      expect(done).toBe(false);
      read += value;
    }
    expect(signal!.aborted).toBe(false);
    controller.abort();
    expect(signal!.aborted).toBe(true);
    // the stream ends, rather than waiting for a model that will never answer
    while (!(await reader.read()).done);
  });

  test("a middleware of the site runs before the route, and can refuse a question", async () => {
    const model = mockModel(text("never"));
    const app = createSite({ files: [] }).plugins(chatPlugin({ model }), {
      name: "site:rate-limit",
      middleware: {
        handle: async (request, next, { page }) =>
          page === "/_ai/chat" && request.headers.get("x-forwarded-for") === "1.2.3.4"
            ? new Response("Too Many Requests", { status: 429 })
            : next(),
      },
    });
    const get = serve(app);
    const refused = await post(get, [question("Hi")], {
      headers: { "x-forwarded-for": "1.2.3.4" },
    });
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe("Too Many Requests");
    expect(model.doStreamCalls).toHaveLength(0);
    await chunks(await post(get, [question("Hi")]));
    expect(model.doStreamCalls).toHaveLength(1);
  });
});

test("every pack has a text for every key of the chat", () => {
  const packs = chatPlugin({ model: mockModel() }).translations!;
  const keys = [...translationKeys].toSorted();
  for (const pack of Object.values(packs)) expect(Object.keys(pack).toSorted()).toEqual(keys);
});

test("a site in Japanese gets the texts of the chat in Japanese", async () => {
  const app = createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] })
    .plugins(content, llmsPlugin(), chatPlugin({ model: mockModel() }))
    .config({ site: { lang: "ja" } });
  await serve(app)("/");
  const { translations } = getSiteContext();
  expect(translations.ja).toMatchObject(packs.ja);
  expect(translations.ja?.["Ask AI(AI chat)"]).toBe("AI に質問");
});
