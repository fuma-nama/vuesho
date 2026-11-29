// @vitest-environment jsdom
// The dialog of the plugin in the app of a site, with the options the server gives it for the language of the page.
import { afterEach, expect, test, vi } from "vitest";
import { h } from "vue";
import { createSite } from "vuesho/config";
import { stubBrowser } from "@vuesho/testing/dom";
import { openSearchDialog, readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";
import algoliaTheme from "@vuesho/algolia/theme";
import { algoliaPlugin, type AlgoliaPluginOptions } from "../src";

stubBrowser();

const requests: unknown[] = [];
vi.mock("algoliasearch/lite", () => ({
  liteClient: (appId: string, apiKey: string) => ({
    searchForHits: async (args: unknown) => {
      requests.push({ appId, apiKey, args });
      return {
        results: [
          {
            hits: [
              {
                objectID: "1",
                url: "/install",
                title: "Installation",
                page_id: "/install",
                content: "Node.js 24",
              },
            ],
          },
        ],
      };
    },
  }),
}));

afterEach(() => {
  requests.length = 0;
});

/** Opens the dialog of a site with `algoliaPlugin(options)`, with the options its server gives the dialog. */
const open = (options: AlgoliaPluginOptions) =>
  openSearchDialog(createSite({ files: [] }).plugins(algoliaPlugin(options)), algoliaTheme);

const options = { appId: "DIALOG", apiKey: "dialog-key", indexName: "docs" };

test("the dialog searches the index with a client of the search key of the plugin", async () => {
  await open(options);
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation", "Node.js 24"]));
  expect(requests).toEqual([
    {
      appId: "DIALOG",
      apiKey: "dialog-key",
      args: {
        requests: [
          {
            type: "default",
            indexName: "docs",
            query: "node",
            distinct: 5,
            hitsPerPage: 10,
            filters: undefined,
          },
        ],
      },
    },
  ]);
  // without `showAlgolia`, no label
  expect(document.body.textContent).not.toContain("Search powered by Algolia");
});

test("`showAlgolia` shows the label of Algolia", async () => {
  await open({ ...options, showAlgolia: true });
  expect(document.body.textContent).toContain("Search powered by Algolia");
});

test("the dialog renders `search-footer` of the site's theme in its footer", async () => {
  const site = createSite({ files: [] }).plugins(algoliaPlugin({ ...options, showAlgolia: true }));
  const theme = { slots: { "search-footer": () => h("a", { href: "/help" }, "Help") } };
  await openSearchDialog(site, algoliaTheme, "en", theme);
  expect(document.body.textContent).toContain("Search powered by Algolia");
  expect(document.querySelector('a[href="/help"]')?.textContent).toBe("Help");
});
