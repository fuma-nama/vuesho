import { afterEach, expect, test, vi } from "vitest";
import { createSite, type Plugin, type SourceFile } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { getSearchDialogProps, serve } from "@vuesho/testing/serve";
import { meilisearchPlugin } from "../src";

// Tests the options the plugin gives its dialog, and the documents a build writes to the index.

const calls: { method: string; args: unknown }[] = [];
const task = { waitTask: async () => ({ status: "succeeded" }) };
vi.mock("meilisearch", () => ({
  Meilisearch: class {
    constructor(args: unknown) {
      calls.push({ method: "client", args });
    }
    index(name: string) {
      calls.push({ method: "index", args: name });
      return {
        updateSettings: (args: unknown) => (calls.push({ method: "updateSettings", args }), task),
        addDocuments: (args: unknown) => (calls.push({ method: "addDocuments", args }), task),
        deleteDocuments: (args: unknown) => (calls.push({ method: "deleteDocuments", args }), task),
      };
    }
  },
}));
afterEach(() => {
  calls.length = 0;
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
          contents: [
            { content: "Install the package." },
            { heading: "requirements", content: "Node.js 24 or later is required." },
          ],
        }
      : undefined,
};

const options = { host: "https://ms.example.com", apiKey: "search-key", indexName: "docs" };

/** A site with `plugin`, which serves and builds it, with the options it gives the search dialog of a language. */
function siteOf(plugin: Plugin<any>, languages?: string[]) {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  const served = serve(createSite({ files }, { i18n }).plugins(content, plugin));
  return Object.assign(served, { dialog: (lang: string) => getSearchDialogProps(served, lang) });
}

const documentsOf = () =>
  calls.find((call) => call.method === "addDocuments")!.args as Record<string, unknown>[];

test("the dialog receives the search key", async () => {
  const plugin = meilisearchPlugin({ ...options, writeApiKey: "admin-key", tags: [] });
  const dialog = await (await siteOf(plugin)).dialog("en");
  expect(dialog).toEqual({ ...options, tags: [] });
  // the admin key stays on the server
  expect(JSON.stringify(dialog)).not.toContain("admin-key");
});

test("a build replaces the documents of the index with the pages", async () => {
  await (await siteOf(meilisearchPlugin({ ...options, writeApiKey: "admin-key" }))).build();
  expect(calls.map((call) => call.method)).toEqual([
    "client",
    "index",
    "updateSettings",
    "addDocuments",
    "deleteDocuments",
  ]);
  expect(calls[0]!.args).toEqual({ host: "https://ms.example.com", apiKey: "admin-key" });
  expect(calls[1]!.args).toBe("docs");
  // a document is the title, a heading or a text of a page, with what the dialog shows of the page
  expect(documentsOf()).toContainEqual(
    expect.objectContaining({
      type: "text",
      title: "Installation",
      url: "/guide/install",
      breadcrumbs: ["Guide"],
      heading: "requirements",
      content: "Node.js 24 or later is required.",
    }),
  );
  expect(documentsOf()).toContainEqual(
    expect.objectContaining({ type: "heading", heading: "requirements", content: "Requirements" }),
  );
  // a site without languages searches every document
  for (const document of documentsOf()) expect(document.locale).toBeUndefined();
});

test("on a site with languages, one index holds every language, which the dialog filters by", async () => {
  const started = await siteOf(meilisearchPlugin({ ...options, writeApiKey: "admin-key" }), [
    "en",
    "cn",
  ]);
  const dialog = await started.dialog("cn");
  expect(dialog).toMatchObject({ indexName: "docs", locale: "cn" });
  await started.build();
  expect(calls.filter((call) => call.method === "index").map((call) => call.args)).toEqual([
    "docs",
  ]);
  const locales = new Set(documentsOf().map((document) => document.locale));
  expect(locales).toEqual(new Set(["en", "cn"]));
});

// The plugin fills it through `syncIndexes()` of the core, whose tests cover an empty key.
test("a build without `writeApiKey` leaves the index to the site", async () => {
  await (await siteOf(meilisearchPlugin(options))).build();
  expect(calls).toEqual([]);
});
