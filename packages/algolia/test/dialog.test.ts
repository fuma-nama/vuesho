// @vitest-environment jsdom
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
  expect(document.body.textContent).not.toContain("Search powered by Algolia");
});

test("the dialog filters by the selected tag as a quoted value", async () => {
  await open({
    ...options,
    tags: [{ name: "Ops", value: "Ops AND Dev" }],
    defaultTag: "Ops AND Dev",
  });
  await typeQuery("node");
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({
    args: { requests: [{ filters: 'tag:"Ops AND Dev"' }] },
  });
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
