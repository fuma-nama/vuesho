// @vitest-environment jsdom
// The dialog of the plugin in the app of a site, with the options the server gives it for the language of the page.
import { afterEach, expect, test, vi } from "vitest";
import { createSite } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { stubBrowser } from "@vuesho/testing/dom";
import { openSearchDialog, readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";
import meilisearchTheme from "@vuesho/meilisearch/theme";
import { meilisearchPlugin, type MeilisearchPluginOptions } from "../src";

stubBrowser();

const requests: unknown[] = [];
vi.mock("meilisearch", () => ({
  Meilisearch: class {
    constructor(private config: { host: string; apiKey: string }) {}
    index(indexName: string) {
      return {
        search: async (query: string, params: unknown) => {
          requests.push({ ...this.config, indexName, query, params });
          return {
            hits: [
              {
                id: 0,
                type: "page",
                title: "Installation",
                url: "/install",
                content: "Installation",
              },
              {
                id: 2,
                type: "text",
                title: "Installation",
                url: "/install",
                heading: "requirements",
                content: "Node.js 24",
              },
            ],
          };
        },
      };
    }
  },
}));

afterEach(() => {
  requests.length = 0;
});

/** Opens the dialog of a site with `meilisearchPlugin(options)` in `lang`, with the options its server gives. */
function open(options: MeilisearchPluginOptions, languages?: string[], lang = "en") {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  // The app of a test is in English, so it reads the options of `lang` at the path of English.
  return openSearchDialog(
    createSite({ files: [] }, { i18n }).plugins(meilisearchPlugin(options)),
    meilisearchTheme,
    lang,
  );
}

const options = { host: "https://ms.example.com", apiKey: "dialog-key", indexName: "docs" };

test("the dialog searches the index with the search key, and groups the documents by page", async () => {
  await open(options);
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation", "Node.js 24"]));
  expect(requests).toEqual([{ ...options, query: "node", params: { filter: [], limit: 20 } }]);
  expect(document.body.textContent).toContain("Search powered by Meilisearch");
});

test("on a site with languages, the dialog searches the documents of its language and tag", async () => {
  await open(
    { ...options, tags: [{ name: "Guide", value: "guide" }], defaultTag: "guide" },
    ["en", "cn"],
    "cn",
  );
  await typeQuery("node");
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({
    params: { filter: ['locale = "cn"', 'tag = "guide"'], limit: 20 },
  });
  // with tags, the label is in the list of tags
  expect(document.body.textContent).toContain("Search powered by Meilisearch");
});
