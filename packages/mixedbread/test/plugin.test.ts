import { afterEach, expect, test, vi } from "vitest";
import { createSite, type Plugin, type SourceFile } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { getSearchDialogProps, serve } from "@vuesho/testing/serve";
import { mixedbreadPlugin } from "../src";

// Tests the options the plugin gives its dialog, the search route, and the files a build uploads to the store.

const calls: { method: string; args: unknown }[] = [];
/** the files the store has before a build */
let stored: { id: string; external_id: string; metadata: { hash: string } }[] = [];
vi.mock("@mixedbread/sdk", () => ({
  default: class {
    constructor(args: unknown) {
      calls.push({ method: "client", args });
    }
    stores = {
      search: async (args: unknown) => {
        calls.push({ method: "search", args });
        return {
          data: [
            {
              file_id: "f1",
              chunk_index: 0,
              text: "Installation",
              metadata: { title: "Installation", url: "/guide/install", breadcrumbs: ["Guide"] },
              generated_metadata: { kind: "page" },
            },
            {
              file_id: "f1",
              chunk_index: 3,
              text: "Node.js 24 or later is required.",
              metadata: { title: "Installation", url: "/guide/install", breadcrumbs: ["Guide"] },
              generated_metadata: { kind: "text", heading: "requirements" },
            },
          ],
        };
      },
      files: {
        list: async () => ({ data: stored, pagination: { has_more: false } }),
        upload: async (store: string, file: File, body: unknown) =>
          void calls.push({ method: "upload", args: { store, name: file.name, body } }),
      },
    };
    files = { delete: async (id: string) => void calls.push({ method: "delete", args: id }) };
  },
}));
afterEach(() => {
  calls.length = 0;
  stored = [];
});

const files: SourceFile<{ pageData: { title?: string }; metaData: {} }>[] = [
  { type: "page", path: "index.md", data: { title: "Introduction" } },
  { type: "page", path: "guide/install.md", data: { title: "Installation" } },
  { type: "meta", path: "guide/meta.json", data: { title: "Guide" } },
];

/** the headings and text of each page, as a content source gives them */
const content: Plugin = {
  name: "content",
  getPageStructuredData: (page) =>
    page.url.endsWith("/guide/install")
      ? {
          headings: [{ id: "requirements", content: "Requirements" }],
          contents: [{ heading: "requirements", content: "Node.js 24 or later is required." }],
        }
      : undefined,
};

/** A site with `plugin`, which serves and builds it, with the options it gives the search dialog of a language. */
function siteOf(plugin: Plugin<any>, languages?: string[]) {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  const served = serve(createSite({ files }, { i18n }).plugins(content, plugin));
  return Object.assign(served, { dialog: (lang: string) => getSearchDialogProps(served, lang) });
}

const options = { storeIdentifier: "docs", apiKey: "search-key" };

test("the dialog fetches the results from the server, which keeps the keys", async () => {
  const started = await siteOf(mixedbreadPlugin({ ...options, writeApiKey: "write-key" }));
  const dialog = await started.dialog("en");
  // each search is a request to Mixedbread, so the dialog waits longer after a keystroke
  expect(dialog).toEqual({ delayMs: 300, type: "fetch" });
  expect(JSON.stringify(dialog)).not.toMatch(/search-key|write-key/);
});

test("the search route searches the store with the search key, and groups the chunks by page", async () => {
  const started = await siteOf(mixedbreadPlugin({ ...options, rerank: true }));
  const response = await started("/_vuesho/search/en?query=node&tag=guide");
  expect(await response.json()).toEqual([
    {
      id: "f1",
      type: "page",
      content: "Installation",
      breadcrumbs: ["Guide"],
      url: "/guide/install",
    },
    {
      id: "f1-3",
      type: "text",
      content: "Node.js 24 or later is required.",
      url: "/guide/install#requirements",
    },
  ]);
  expect(calls[0]).toEqual({ method: "client", args: { apiKey: "search-key" } });
  expect(calls[1]!.args).toMatchObject({
    query: "node",
    store_identifiers: ["docs"],
    top_k: 10,
    filters: { all: [{ key: "tags", operator: "contains", value: "guide" }] },
    search_options: { return_metadata: true, rerank: true },
  });
});

test("on a site with languages, one store holds every language, and each route searches its own", async () => {
  const started = await siteOf(mixedbreadPlugin({ ...options, writeApiKey: "write-key" }), [
    "en",
    "cn",
  ]);
  await started("/_vuesho/search/cn?query=node");
  expect(calls.find((call) => call.method === "search")!.args).toMatchObject({
    filters: { all: [{ key: "locale", operator: "eq", value: "cn" }] },
  });

  calls.length = 0;
  await started.build();
  const ids = calls
    .filter((call) => call.method === "upload")
    .map((call) => (call.args as { body: { external_id: string } }).body.external_id);
  expect(ids.sort()).toEqual(["cn:/cn", "cn:/cn/guide/install", "en:/en", "en:/en/guide/install"]);
});

test("a build uploads a file per page, and deletes the files of removed pages", async () => {
  stored = [{ id: "old", external_id: "/removed", metadata: { hash: "x" } }];
  await (await siteOf(mixedbreadPlugin({ ...options, writeApiKey: "write-key" }))).build();
  expect(calls[0]).toEqual({ method: "client", args: { apiKey: "write-key" } });
  expect(calls.filter((call) => call.method === "upload").map((call) => call.args)).toContainEqual({
    store: "docs",
    name: "Installation.mxjson",
    body: {
      external_id: "/guide/install",
      metadata: expect.objectContaining({
        title: "Installation",
        url: "/guide/install",
        breadcrumbs: ["Guide"],
        tags: [],
      }),
    },
  });
  expect(calls.filter((call) => call.method === "delete").map((call) => call.args)).toEqual([
    "old",
  ]);
});

// The plugin fills it through `syncIndexes()` of the core, whose tests cover an empty key.
test("a build without `writeApiKey` leaves the store to the site", async () => {
  await (await siteOf(mixedbreadPlugin(options))).build();
  expect(calls).toEqual([]);
});
