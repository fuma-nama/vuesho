// @vitest-environment jsdom
// The tools of WebMCP in the browser, registered on a fake `document.modelContext` as the spec describes it.
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h } from "vue";
import type { PageContent } from "vuesho/config";
import { baseTheme } from "vuesho/theme";
import { mount as mountApp } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import webmcpTheme from "@vuesho/ai/theme/webmcp";

type Tool = {
  name: string;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: object) => Promise<unknown>;
};

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "modelContext");
});

/** The app of a site with the theme of WebMCP. */
async function mount() {
  const tools = new Map<string, Tool>();
  const signals: AbortSignal[] = [];
  Object.defineProperty(document, "modelContext", {
    configurable: true,
    value: {
      async registerTool(tool: Tool, { signal }: { signal: AbortSignal }) {
        tools.set(tool.name, tool);
        signals.push(signal);
      },
    },
  });
  const install: PageContent = {
    url: "/guide/install",
    kind: "content",
    params: {},
    data: {},
    pageData: { title: "Install" },
    toc: [],
  };
  const { state, router, provide } = await createTestState({
    theme: { extends: baseTheme },
    plugins: [{ plugin: "ai:webmcp", module: "@vuesho/ai/theme/webmcp", theme: webmcpTheme }],
    pages: [install],
  });
  const { Root } = state.theme;
  const app = createApp({ render: () => h(Root!, null, { default: () => null }) });
  provide(app);
  const { unmount } = mountApp(app);
  await vi.waitFor(() => expect(tools.size).toBe(3));
  return { tools, signals, router, state, unmount };
}

/**
 * Stubs the requests of the tools: their data, of a site whose search is `search`, with `pages`, and the other
 * `responses` by path.
 */
function stubFetch(
  responses: Record<string, unknown>,
  { search = "dynamic", pages = [] }: { search?: "static" | "dynamic"; pages?: object[] } = {},
) {
  const data = { index: { type: search === "static" ? "static" : "fetch" }, pages };
  // The search of the API requests a `URL`, and the others a string.
  const fetch = vi.fn(async (url: string | URL) => {
    // A site with a base path serves the same routes after it.
    const path = new URL(url, location.origin).pathname.replace(/^\/docs\//, "/");
    const body = path === "/_ai/webmcp.json" ? data : responses[path];
    if (body === undefined) return new Response(null, { status: 404 });
    return typeof body === "string" ? new Response(body) : Response.json(body);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test("three tools, read-only but `open_page`, unregistered when the app unmounts", async () => {
  const { tools, signals, unmount } = await mount();
  expect([...tools.keys()]).toEqual(["search_docs", "read_page", "open_page"]);
  expect([...tools.values()].map((tool) => tool.annotations?.readOnlyHint)).toEqual([
    true,
    true,
    undefined,
  ]);
  unmount();
  expect(signals.every((signal) => signal.aborted)).toBe(true);
});

test("`read_page` reads the Markdown of a page agents read, and `open_page` navigates", async () => {
  const fetch = stubFetch(
    { "/index.md": "# Home", "/guide/install.md": "# Install", "/secret.md": "# Secret" },
    {
      pages: [
        { path: "/", markdownUrl: "/index.md" },
        { path: "/guide/install", markdownUrl: "/guide/install.md" },
      ],
    },
  );
  const { tools, router } = await mount();
  expect(await tools.get("read_page")!.execute({ url: "/" })).toBe("# Home");
  expect(await tools.get("read_page")!.execute({ url: "/guide/install/#usage" })).toBe("# Install");
  // A URL of the site, or the path of the Markdown, names the page as for `get_page` of MCP.
  expect(await tools.get("read_page")!.execute({ url: "https://acme.dev/guide/install" })).toBe(
    "# Install",
  );
  expect(await tools.get("read_page")!.execute({ url: "/guide/install.md" })).toBe("# Install");
  // A page that isn't in the list, like one `llms.txt` leaves out, isn't read.
  await expect(tools.get("read_page")!.execute({ url: "/secret" })).rejects.toThrow(
    "page not found: /secret",
  );
  await expect(tools.get("read_page")!.execute({ url: "/missing" })).rejects.toThrow(
    "page not found: /missing",
  );
  expect(fetch).toHaveBeenCalledWith("/guide/install.md");
  expect(await tools.get("open_page")!.execute({ url: "/guide/install" })).toBe(
    "opened /guide/install",
  );
  expect(router.currentRoute.value.path).toBe("/guide/install");
});

test("`search_docs` calls the API of a server", async () => {
  const results = [{ id: "/install", url: "/install", type: "page", content: "Install" }];
  const fetch = stubFetch({ "/_ai/search/en": results });
  const { tools } = await mount();
  // A reader's page requests nothing for the tools.
  expect(fetch).not.toHaveBeenCalled();
  expect(await tools.get("search_docs")!.execute({ query: "install" })).toEqual(results);
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
    "/_ai/webmcp.json",
    `${location.origin}/_ai/search/en?query=install`,
  ]);
});

test("`search_docs` requests the search API after the base path", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  try {
    const fetch = stubFetch({ "/_ai/search/en": [] });
    const { tools } = await mount();
    await tools.get("search_docs")!.execute({ query: "install" });
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "/docs/_ai/webmcp.json",
      `${location.origin}/docs/_ai/search/en?query=install`,
    ]);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("`search_docs` loads the index of a static site once, and searches it", async () => {
  const { createIndex, saveIndex } = await import("../src/search");
  const index = createIndex("en", [
    { url: "/install", title: "Install", description: null, content: "Run the installer." },
    { url: "/deploy", title: "Deploy", description: null, content: "Upload the output." },
  ]);
  const fetch = stubFetch({ "/_ai/search/en.json": saveIndex("en", index) }, { search: "static" });
  const { tools } = await mount();
  const search = tools.get("search_docs")!;
  expect(await search.execute({ query: "installer" })).toEqual([
    { id: "/install", url: "/install", type: "page", content: "Install" },
  ]);
  expect(await search.execute({ query: "upload" })).toEqual([
    { id: "/deploy", url: "/deploy", type: "page", content: "Deploy" },
  ]);
  // The index, besides the data of the tools on each call.
  expect(fetch.mock.calls.filter(([url]) => String(url) !== "/_ai/webmcp.json")).toHaveLength(1);
});

test("`search_docs` of a static site searches the index of the language the reader goes to", async () => {
  const { createIndex, saveIndex } = await import("../src/search");
  const page = (url: string, content: string) => ({ url, title: url, description: null, content });
  const fetch = stubFetch(
    {
      "/_ai/search/en.json": saveIndex("en", createIndex("en", [page("/install", "installer")])),
      "/_ai/search/cn.json": saveIndex("cn", createIndex("cn", [page("/cn/setup", "setup")])),
    },
    { search: "static" },
  );
  // The tools stay registered in the root while the reader goes to a page in another language.
  const { tools, state } = await mount();
  const search = tools.get("search_docs")!;
  expect(await search.execute({ query: "installer" })).toHaveLength(1);
  state.lang = "cn";
  expect(await search.execute({ query: "setup" })).toEqual([
    { id: "/cn/setup", url: "/cn/setup", type: "page", content: "/cn/setup" },
  ]);
  expect(await search.execute({ query: "installer" })).toEqual([]);
  expect(fetch.mock.calls.filter(([url]) => String(url) !== "/_ai/webmcp.json")).toHaveLength(2);
});
