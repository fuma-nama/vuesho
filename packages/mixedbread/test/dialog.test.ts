// @vitest-environment jsdom
// The dialog of the plugin in the app of a site, with the options the server gives it, fetching from the search route.
import { afterEach, expect, test, vi } from "vitest";
import { createSite } from "vuesho/config";
import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog, useIndexSearch } from "vuesho/theme";
import { stubBrowser } from "@vuesho/testing/dom";
import { openSearchDialog, readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";
import mixedbreadTheme from "@vuesho/mixedbread/theme";
import { mixedbreadPlugin, type MixedbreadPluginOptions } from "../src";

stubBrowser();

const requests: string[] = [];
const fetch = vi.fn(async (input: RequestInfo | URL) => {
  const url = new URL(String(input));
  requests.push(`${url.pathname}${url.search}`);
  return Response.json([
    { id: "f1", type: "page", content: "Installation", url: "/install" },
    { id: "f1-3", type: "text", content: "Node.js 24", url: "/install#requirements" },
  ]);
});

afterEach(() => {
  requests.length = 0;
  vi.unstubAllGlobals();
  stubBrowser();
});

/**
 * Opens the dialog of a site with `mixedbreadPlugin(options)`, with the options its server gives the dialog, in the
 * plugin's theme or in `theme`.
 */
function open(options: MixedbreadPluginOptions, theme: PluginTheme = mixedbreadTheme) {
  // The server reads the site data without `fetch`, so each request of the dialog is a search.
  vi.stubGlobal("fetch", fetch);
  return openSearchDialog(createSite({ files: [] }).plugins(mixedbreadPlugin(options)), theme);
}

test("the dialog fetches the results of the route of its language, with its tag", async () => {
  await open({
    storeIdentifier: "docs",
    tags: [{ name: "Guide", value: "guide" }],
    defaultTag: "guide",
    delayMs: 0,
  });
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation", "Node.js 24"]));
  expect(requests).toEqual(["/_vuesho/search/en?query=node&tag=guide"]);
  expect(document.body.textContent).toContain("Search powered by Mixedbread");
});

test("the dialog requests the route of its language after the base path", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  try {
    await open({ storeIdentifier: "docs", delayMs: 0 });
    await typeQuery("node");
    await vi.waitFor(() => expect(requests).toEqual(["/docs/_vuesho/search/en?query=node"]));
  } finally {
    vi.unstubAllEnvs();
  }
});

test("a dialog of the site's own searches with `useIndexSearch()` alone", async () => {
  await open(
    { storeIdentifier: "docs", delayMs: 0 },
    {
      slots: {
        "search-dialog": defineDefaultSearchDialog((props, tag) => useIndexSearch(props, tag)),
      },
    },
  );
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation", "Node.js 24"]));
  expect(requests).toEqual(["/_vuesho/search/en?query=node"]);
});
