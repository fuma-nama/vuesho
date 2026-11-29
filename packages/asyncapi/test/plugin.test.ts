import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { createSite, recommendedPreset, type Source } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { renderToString } from "vue/server-renderer";
import { createContentApp } from "@vuesho/testing/app";
import { fetchContent, fetchSentPage, serve } from "@vuesho/testing/serve";
import { asyncapiPlugin, createAsyncAPI, type AsyncAPIPageProps } from "../src";
import { chat } from "./fixtures/chat";
import type { AsyncAPIDocumentData } from "../src/route";
import { asyncapiEntry } from "./render";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const streetlights = path.join(cwd, "fixtures/streetlights.yaml");

function siteOf(
  options: {
    dynamic?: boolean;
    i18n?: boolean;
    per?: "operation" | "tag" | "file";
  } = {},
) {
  const asyncapi = createAsyncAPI({ input: { chat, streetlights } });
  const sourceOptions = { per: options.per };
  const source = options.dynamic
    ? asyncapi.dynamicSource(sourceOptions)
    : asyncapi.staticSource(sourceOptions);
  return async () => {
    const content = (await source) as Source;
    const app = createSite(
      content,
      options.i18n
        ? { i18n: defineI18n({ languages: ["en", "ja"], defaultLanguage: "en" }) }
        : undefined,
    ).plugins(asyncapiPlugin(), recommendedPreset());
    return serve(app);
  };
}

/** The names of the pages of the page tree of a language, by URL. */
async function namesOf(get: ReturnType<typeof serve>, lang = "en") {
  const site = await get.siteData(lang);
  const pages = (site.tree.data as { children: { url: string; name: string }[] }).children;
  return Object.fromEntries(pages.map((page) => [page.url, page.name]));
}

describe("a static source", async () => {
  const get = await siteOf()();

  test("a page has the body of the theme, with the props of the operation, its data and the data route of its document", async () => {
    const content = await fetchContent(get, "/onSaid");
    expect(content.pageData).toMatchObject({ title: "On said", full: true });
    expect(content.data).toEqual({
      title: "On said",
      description: "Receives **what is said**.",
      full: true,
    });
    expect(content.body).toEqual({
      type: "asyncapi",
      props: {
        document: "chat",
        operations: [{ id: "onSaid", action: "send" }],
        showDescription: false,
      } satisfies AsyncAPIPageProps,
    });
    expect(content.pageData.dataRoutes).toEqual(["/_asyncapi/chat.json"]);
    expect(content.toc).toEqual([]);
  });

  test("each document has a shared data route, which a build generates", async () => {
    const response = await get("/_asyncapi/chat.json");
    expect(response.status).toBe(200);
    const value = (await response.json()) as AsyncAPIDocumentData;
    expect(value.document.info.title).toBe("Chat");
    expect(Object.keys(value)).toEqual(["document"]);

    const { files } = await get.build();
    expect(files.has("/_asyncapi/chat.json")).toBe(true);
    expect(files.has("/_asyncapi/streetlights.json")).toBe(true);
  });

  test("the page tree shows the direction of the messages of an operation for readers", async () => {
    const names = await namesOf(get);
    // Readers receive what the application sends, and send what it receives.
    expect(names["/onSaid"]).toContain('role="img" aria-label="Receive" title="Receive"');
    expect(names["/onSaid"]).toContain("text-green-600 dark:text-green-400");
    expect(names["/say"]).toContain('role="img" aria-label="Send" title="Send"');
    expect(names["/say"]).toContain("text-blue-600 dark:text-blue-400");
  });

  test("the stylesheet of the plugin lists the classes of the icons of the page tree", async () => {
    const names = await namesOf(get);
    const listed = new Set(
      (
        JSON.parse(
          /@source inline\((".*")\)/.exec(
            readFileSync(new URL("../dist/classes.css", import.meta.url), "utf8"),
          )![1]!,
        ) as string
      ).split(" "),
    );
    const classes = new Set(
      [...JSON.stringify(names).matchAll(/class=\\"([^"\\]+)\\"/g)].flatMap(([, own]) =>
        own!.split(" "),
      ),
    );
    // The classes of Lucide name the icons, and have no styles.
    for (const name of [...classes].filter((each) => !each.startsWith("lucide"))) {
      expect(listed, name).toContain(name);
    }
  });

  test("the Markdown of a page and `llms-full.txt` have the operations, with their types", async () => {
    const markdown = await (await get("/onSaid.md")).text();
    expect(markdown).toContain("# On said");
    expect(markdown).toContain("Chat sends these messages to you.");
    expect(markdown).toContain("## Servers\n\n- `ws://localhost:8080` (Local, ws)");
    expect(markdown).toContain("export type OnSaidMessage = SaidPayload;");

    const full = await (await get("/llms-full.txt")).text();
    expect(full).toContain("You send these messages to Chat.");
  });
});

test("a page of several operations shows their descriptions in its body, and the Markdown has them", async () => {
  const get = await siteOf({ per: "file" })();
  const content = await fetchContent(get, "/chat");
  expect(content.body).toMatchObject({ props: { showDescription: true } });
  expect(await (await get("/chat.md")).text()).toContain("Receives **what is said**.");
});

test("the search records have the titles of the operations on a page of several, and their messages", async () => {
  const get = await siteOf({ dynamic: true, per: "file" })();
  // The summary of a message is a text under the heading of the message, under the heading of its operation.
  expect(await get.search("said")).toContainEqual(
    expect.objectContaining({
      type: "text",
      content: "Someone said something.",
      url: "/chat#on-said.messages.said",
    }),
  );
  const content = await fetchContent(get, "/chat");
  expect(content.toc).toEqual([
    { depth: 2, title: "On said", url: "#on-said" },
    { depth: 2, title: "Say", url: "#say" },
  ]);
});

test("the pages are in every language, with the label of the direction", async () => {
  const get = await siteOf({ i18n: true })();
  expect((await namesOf(get, "ja"))["/ja/onSaid"]).toContain('aria-label="受信"');
  const content = await fetchContent(get, "/ja/onSaid");
  expect(content.body).toMatchObject({ props: { document: "chat" } });
});

test("the documents of two `createAsyncAPI()` that share an ID render on the pages of their own sources", async () => {
  const named = (host: string) => ({ ...chat, servers: { local: { host, protocol: "ws" } } });
  const one = createAsyncAPI({ input: { chat: named("one.example.com") } });
  const two = createAsyncAPI({ input: { chat: named("two.example.com") } });
  const get = serve(
    createSite({
      one: await one.staticSource({ baseDir: "one" }),
      two: await two.staticSource({ baseDir: "two" }),
    }).plugins(asyncapiPlugin(), recommendedPreset()),
  );
  for (const [name, other] of [
    ["one", "two"],
    ["two", "one"],
  ]) {
    const page = await fetchSentPage(get, `/${name}/onSaid`);
    expect(page.content.body).toMatchObject({ props: { document: "chat", source: name } });
    expect(page.content.pageData.dataRoutes).toEqual([`/_asyncapi/${name}/chat.json`]);
    const { app } = await createContentApp(asyncapiEntry(), page.content, page.data);
    const html = await renderToString(app);
    expect(html).toContain(`ws://${name}.example.com`);
    expect(html).not.toContain(`ws://${other}.example.com`);
  }
  const { files } = await get.build();
  expect([...files.keys()].filter((file) => file.startsWith("/_asyncapi/")).sort()).toEqual([
    "/_asyncapi/one/chat.json",
    "/_asyncapi/two/chat.json",
  ]);
});
