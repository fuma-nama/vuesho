// @vitest-environment jsdom
// The dialog of the plugin in the app of a site, with the options the server gives it for the language of the page.
import { afterEach, expect, test, vi } from "vitest";
import { h } from "vue";
import { createSite, type Plugin } from "vuesho/config";
import { stubBrowser } from "@vuesho/testing/dom";
import { openSearchDialog, readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";
import oramaCloudTheme from "@vuesho/orama-cloud/theme";
import { oramaCloudPlugin } from "../src";

stubBrowser();

const requests: unknown[] = [];
vi.mock("@orama/core", () => ({
  OramaCloud: class {
    constructor(private readonly keys: unknown) {}
    async search(params: unknown) {
      requests.push({ keys: this.keys, params });
      const document = {
        id: "1",
        page_id: "/install",
        title: "Installation",
        url: "/install",
        content: "Node.js 24",
      };
      return { hits: [], groups: [{ values: ["/install"], result: [{ id: "1", document }] }] };
    }
  },
}));

afterEach(() => {
  requests.length = 0;
});

/** Opens the dialog of the theme in a site with `plugin`, with the options its server gives the dialog. */
const open = (plugin: Plugin) =>
  openSearchDialog(createSite({ files: [] }).plugins(plugin), oramaCloudTheme);

const options = { projectId: "P", apiKey: "public-key", datasource: "ds-en" };

test("the dialog searches the datasource with the public key of the plugin", async () => {
  await open(oramaCloudPlugin(options));
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation", "Node.js 24"]));
  expect(requests).toEqual([
    {
      keys: { projectId: "P", apiKey: "public-key" },
      params: {
        datasources: ["ds-en"],
        term: "node",
        where: {},
        limit: 20,
        properties: ["title", "section", "content"],
        groupBy: { max_results: 7, properties: ["page_id"] },
      },
    },
  ]);
  // the label of Orama shows by default
  expect(document.body.textContent).toContain("Search powered by Orama");
});

test("`showOrama: false` hides the label of Orama", async () => {
  await open(oramaCloudPlugin({ ...options, showOrama: false }));
  expect(document.body.textContent).not.toContain("Search powered by Orama");
});

test("`searchOptions` are the parameters of each search, over the datasource of the language", async () => {
  await open(
    oramaCloudPlugin({ ...options, searchOptions: { threshold: 0, where: { tag: "guide" } } }),
  );
  await typeQuery("node");
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({
    params: { datasources: ["ds-en"], term: "node", threshold: 0, where: { tag: "guide" } },
  });
});

test("the dialog renders `search-footer` of the site's theme in its footer", async () => {
  const theme = { slots: { "search-footer": () => h("a", { href: "/help" }, "Help") } };
  await openSearchDialog(
    createSite({ files: [] }).plugins(oramaCloudPlugin(options)),
    oramaCloudTheme,
    "en",
    theme,
  );
  expect(document.querySelector('a[href="/help"]')?.textContent).toBe("Help");
});
