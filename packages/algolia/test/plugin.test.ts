import { afterEach, expect, test, vi } from "vitest";
import { createSite, type Plugin, type SourceFile } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { buildIndexDefault } from "vuesho/search";
import { getSearchDialogProps, serve } from "@vuesho/testing/serve";
import { algoliaPlugin } from "../src";

// Tests the options the plugin gives its dialog, and the records a build writes to the index.

const calls: { method: string; args: unknown }[] = [];
vi.mock("algoliasearch", () => ({
  algoliasearch: (appId: string, key: string) => {
    calls.push({ method: "client", args: [appId, key] });
    return {
      setSettings: async (args: unknown) => void calls.push({ method: "setSettings", args }),
      replaceAllObjects: async (args: unknown) =>
        void calls.push({ method: "replaceAllObjects", args }),
    };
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

const options = { appId: "APP", apiKey: "search-key", indexName: "docs" };

/** A site with `plugin`, which serves and builds it, with the options it gives the search dialog of a language. */
function siteOf(plugin: Plugin<any>, languages?: string[]) {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  const served = serve(createSite({ files }, { i18n }).plugins(content, plugin));
  return Object.assign(served, { dialog: (lang: string) => getSearchDialogProps(served, lang) });
}

test("the dialog receives the search key", async () => {
  const plugin = algoliaPlugin({ ...options, writeApiKey: "write-key", tags: [] });
  const dialog = await (await siteOf(plugin)).dialog("en");
  expect(dialog).toEqual({ ...options, tags: [] });
  // the write key stays on the server
  expect(JSON.stringify(dialog)).not.toContain("write-key");
});

test("a build replaces the records of the index with the pages", async () => {
  await (await siteOf(algoliaPlugin({ ...options, writeApiKey: "write-key" }))).build();
  expect(calls.map((call) => call.method)).toEqual(["client", "setSettings", "replaceAllObjects"]);
  expect(calls[0]!.args).toEqual(["APP", "write-key"]);
  const { indexName, objects } = calls[2]!.args as {
    indexName: string;
    objects: { url: string; breadcrumbs?: string[]; section?: string; content: string }[];
  };
  expect(indexName).toBe("docs");
  // a record has the fields the dialog reads: its title, the id of its page, its URL and its content
  expect(objects).toContainEqual(
    expect.objectContaining({
      title: "Installation",
      page_id: "/guide/install",
      url: "/guide/install",
      breadcrumbs: ["Guide"],
      section: "Requirements",
      content: "Node.js 24 or later is required.",
    }),
  );
  expect(objects).toContainEqual(
    expect.objectContaining({
      title: "Installation",
      page_id: "/guide/install",
      url: "/guide/install",
      content: "Install the package.",
    }),
  );
});

test("the other fields `buildIndex` returns are in every record of the page", async () => {
  const plugin = algoliaPlugin({
    ...options,
    writeApiKey: "write-key",
    async buildIndex(page) {
      return { ...(await buildIndexDefault.call(this, page)), version: "v2" };
    },
  });
  await (await siteOf(plugin)).build();
  const { objects } = calls[2]!.args as { objects: { page_id: string; version?: string }[] };
  expect(objects.length).toBeGreaterThan(1);
  for (const object of objects) expect(object.version).toBe("v2");
});

test("on a site with languages, each language has its own index", async () => {
  const started = await siteOf(algoliaPlugin({ ...options, writeApiKey: "write-key" }), [
    "en",
    "cn",
  ]);
  expect((await started.dialog("cn")).indexName).toBe("docs_cn");
  await started.build();
  const indexes = calls
    .filter((call) => call.method === "replaceAllObjects")
    .map((call) => (call.args as { indexName: string }).indexName);
  expect(indexes).toEqual(["docs_en", "docs_cn"]);
});

// The plugin fills it through `syncIndexes()` of the core, whose tests cover an empty key.
test("a build without `writeApiKey` leaves the index to the site", async () => {
  await (await siteOf(algoliaPlugin(options))).build();
  expect(calls).toEqual([]);
});
