import { describe, expect, test } from "vitest";
import { createSite, llmsPlugin, recommendedPreset, type Plugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { serve } from "@vuesho/testing/serve";
import { mcpPlugin } from "@vuesho/ai/mcp";
import { webmcpPlugin } from "@vuesho/ai/webmcp";

// The MCP server through the fetch handler of a site, as a client of the protocol calls it.

const files = [
  { type: "page", path: "index.md", data: { title: "Home", description: "The start." } },
  { type: "page", path: "guide/install.md", data: { title: "Install" } },
  { type: "page", path: "secret.md", data: { title: "Secret" } },
  { type: "page", path: "draft.md", data: { title: "Draft" } },
] as const;

/** the text and the headings of each page, as a content source gives them */
const content: Plugin = {
  name: "content",
  getPageText: (page) =>
    page.url === "/guide/install" ? "Run the installer." : `The text of ${page.url}.`,
  // `noindex` leaves a page out, like the filter of llms
  transformPage: (_, { path }) => (path === "/draft" ? { noindex: true } : undefined),
};

function site(
  options?: Parameters<typeof mcpPlugin>[0],
  serveOptions?: Parameters<typeof serve>[1],
  plugins: Plugin[] = [],
) {
  const app = createSite({ files: files as never }).plugins(
    content,
    mcpPlugin(options),
    ...plugins,
    recommendedPreset({ llms: { filter: ({ path }) => path !== "/secret" } }),
  );
  const get = serve(app, serveOptions);
  return Object.assign(get, { rpc: rpcOf(get, `${serveOptions?.base ?? "/"}mcp`) });
}

/** a JSON-RPC call of the protocol, answered as JSON or as a stream of events */
function rpcOf(get: (path: string, init?: RequestInit) => Promise<Response>, endpoint = "/mcp") {
  let id = 0;
  return async (method: string, params: object = {}) => {
    const response = await get(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    const data = response.headers.get("content-type")?.includes("text/event-stream")
      ? text
          .split("\n")
          .filter((line) => line.startsWith("data: "))
          .map((line) => line.slice("data: ".length))
          .at(-1)!
      : text;
    return JSON.parse(data) as { result: any; error?: unknown };
  };
}

const call = async (get: ReturnType<typeof site>, name: string, args: object = {}) =>
  (await get.rpc("tools/call", { name, arguments: args })).result as {
    content: { type: string; text: string }[];
    isError?: boolean;
  };

describe("the server", () => {
  test("initializes with the name of the site, and lists its tools as read-only", async () => {
    const get = site();
    const init = await get.rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    });
    expect(init.result.serverInfo).toEqual({ name: "docs", version: "1.0.0" });
    expect(init.result.capabilities.tools).toEqual({ listChanged: false });

    const { tools } = (await get.rpc("tools/list")).result;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual([
      "search",
      "list_pages",
      "get_page",
    ]);
    for (const tool of tools) expect(tool.annotations.readOnlyHint).toBe(true);
  });

  test("`server` names it, and `tools` adds tools with the context as `this`", async () => {
    const get = site({
      server: { name: "Acme Docs", version: "2.0.0" },
      tools(server) {
        const pages = this.getPages().length;
        server.registerTool("count", { description: "Count the pages" }, async () => ({
          content: [{ type: "text", text: String(pages) }],
        }));
      },
    });
    const init = await get.rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    });
    expect(init.result.serverInfo).toEqual({ name: "Acme Docs", version: "2.0.0" });
    expect((await call(get, "count")).content[0]!.text).toBe("4");
  });

  test("`tools` receives the built-in tools, which it can change or remove", async () => {
    const get = site({
      tools(server, { search, list_pages, get_page }) {
        search.remove();
        server.registerTool("search", { description: "Search the site" }, async () => ({
          content: [{ type: "text", text: "from the site's search" }],
        }));
        list_pages.remove();
        get_page.update({ description: "Read a page" });
      },
    });
    const { tools } = (await get.rpc("tools/list")).result;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(["get_page", "search"]);
    expect(tools[0].description).toBe("Read a page");
    expect((await call(get, "search")).content[0]!.text).toBe("from the site's search");
  });

  test("a path of its own, under the base path", async () => {
    const get = serve(
      createSite({ files: files as never })
        .plugins(content, llmsPlugin(), mcpPlugin({ path: "/api/mcp" }))
        .config({}),
      { base: "/docs/" },
    );
    const { result } = await rpcOf(get, "/docs/api/mcp")("tools/list");
    expect(result.tools).toHaveLength(3);
  });
});

describe("the tools", () => {
  test("`search` searches the Markdown of the pages agents read", async () => {
    const get = site();
    const search = async (args: object) =>
      JSON.parse((await call(get, "search", args)).content[0]!.text);
    expect(await search({ query: "installer" })).toEqual([
      { id: "/guide/install", doc: { url: "/guide/install", title: "Install" } },
    ]);
    // the filtered and the `noindex` pages are left out
    expect((await search({ query: "text" })).map((result: { id: string }) => result.id)).toEqual([
      "/",
    ]);
    expect(await search({ query: "secret" })).toEqual([]);
  });

  test("`search` finds what `transformPageMarkdown` adds to the Markdown that `get_page` returns", async () => {
    const get = site(undefined, undefined, [
      {
        name: "site:markdown",
        transformPageMarkdown: (markdown, { path }) =>
          path === "/guide/install" ? `${markdown}\n\nSee the changelog.` : undefined,
      },
    ]);
    const { content } = await call(get, "search", { query: "changelog" });
    expect(JSON.parse(content[0]!.text).map((result: { id: string }) => result.id)).toEqual([
      "/guide/install",
    ]);
    expect((await call(get, "get_page", { url: "/guide/install" })).content[0]!.text).toBe(
      "# Install\n\nRun the installer.\n\nSee the changelog.",
    );
  });

  test("`list_pages` lists the pages with Markdown, without the filtered and the `noindex` ones", async () => {
    const get = site();
    const { content } = await call(get, "list_pages");
    expect(content[0]!.text).toBe("- [Home](/): The start.\n- [Install](/guide/install)");
  });

  test("`get_page` reads the pages that the search read, rather than the data of every page again", async () => {
    let read = 0;
    const counter: Plugin = { name: "counter", transformPage: () => void read++ };
    const get = site(undefined, undefined, [counter]);
    await call(get, "search", { query: "installer" });
    const after = read;
    expect((await call(get, "get_page", { url: "/guide/install" })).content[0]!.text).toBe(
      "# Install\n\nRun the installer.",
    );
    expect((await call(get, "get_page", { url: "/" })).isError).toBeUndefined();
    expect(read).toBe(after);
  });

  test("`get_page` reads a page by its path, its URL or the URL of its Markdown", async () => {
    const get = site(undefined, { base: "/docs/" });
    const expected = "# Install\n\nRun the installer.";
    for (const url of [
      "/guide/install",
      "guide/install/",
      "/guide/install#usage",
      "/docs/guide/install",
      "https://acme.dev/docs/guide/install.md",
    ]) {
      const { content, isError } = await call(get, "get_page", { url });
      expect(isError, url).toBeUndefined();
      expect(content[0]!.text, url).toBe(expected);
    }
    // a URL of the site has the base path
    expect((await call(get, "get_page", { url: "https://acme.dev/guide/install" })).isError).toBe(
      true,
    );
    const root = site();
    expect(
      (await call(root, "get_page", { url: "https://acme.dev/guide/install" })).content[0]!.text,
    ).toBe(expected);
    expect((await call(get, "get_page", { url: "/docs/index.md" })).content[0]!.text).toBe(
      "# Home\n\nThe start.\n\nThe text of /.",
    );
  });

  test("`get_page` refuses a page without Markdown, a `noindex` page and a missing one", async () => {
    const get = site();
    for (const url of ["/secret", "/draft", "/missing", "/guide/install.mdx"]) {
      const result = await call(get, "get_page", { url });
      expect(result.isError, url).toBe(true);
      expect(result.content[0]!.text).toBe(`page not found: ${url}`);
    }
  });

  test("`filter` narrows the pages agents read, and `getDocument` gives the document every tool reads", async () => {
    // the filter leaves out `/`, among the pages with a Markdown version and without `noindex`
    const get = site({
      filter: ({ path }) => path !== "/",
      getDocument(document, { path, pageData }) {
        expect(this.getPages()).toHaveLength(4);
        return path === "/guide/install"
          ? {
              ...document,
              title: `${pageData.title}!`,
              content: `${document.content}\n\nkeywords: setup`,
            }
          : document;
      },
    });
    expect((await call(get, "list_pages")).content[0]!.text).toBe("- [Install!](/guide/install)");
    const ids = async (query: string) =>
      JSON.parse((await call(get, "search", { query })).content[0]!.text).map(
        (result: { id: string }) => result.id,
      );
    expect(await ids("setup")).toEqual(["/guide/install"]);
    expect(await ids("text")).toEqual([]);
    expect((await call(get, "get_page", { url: "/guide/install" })).content[0]!.text).toBe(
      "# Install\n\nRun the installer.\n\nkeywords: setup",
    );
    for (const url of ["/", "/draft", "/secret"]) {
      expect((await call(get, "get_page", { url })).isError, url).toBe(true);
    }
    // a filter can't bring back a `noindex` page, or one without a Markdown version
    const all = site({ filter: () => true });
    expect((await call(all, "list_pages")).content[0]!.text).toBe(
      "- [Home](/): The start.\n- [Install](/guide/install)",
    );
    for (const url of ["/draft", "/secret"]) {
      expect((await call(all, "get_page", { url })).isError, url).toBe(true);
    }
  });

  test("with i18n, `search` and `list_pages` take a language of the site", async () => {
    const app = createSite(
      {
        files: [
          { type: "page", path: "index.md", data: { title: "Home" } },
          { type: "page", path: "index.cn.md", data: { title: "首页" } },
        ] as never,
      },
      { i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }) },
    ).plugins(content, recommendedPreset(), mcpPlugin());
    const get = serve(app);
    const rpc = rpcOf(get);
    const list = async (args: object) =>
      (await rpc("tools/call", { name: "list_pages", arguments: args })).result;
    expect((await list({})).content[0].text).toBe("- [Home](/en)");
    expect((await list({ lang: "cn" })).content[0].text).toBe("- [首页](/cn)");
    expect((await list({ lang: "fr" })).isError).toBe(true);
  });
});

test("the AI plugins fail at start when no page has a Markdown version, and start on a site with no pages", async () => {
  const fails = async (...plugins: Plugin[]) => {
    const get = serve(createSite({ files: files as never }).plugins(content, ...plugins));
    await expect(get("/")).rejects.toThrow(
      "no page of the site has one: list `llmsPlugin()` of `vuesho/config` in `.plugins()`",
    );
  };
  await fails(mcpPlugin());
  await fails(webmcpPlugin());
  await fails(mcpPlugin(), llmsPlugin({ filter: () => false }));
  // a filter of the site narrows the pages with Markdown
  await fails(mcpPlugin({ filter: () => true }));

  const empty = serve(createSite({ files: [] }).plugins(mcpPlugin()));
  expect((await empty("/")).status).toBe(404);
});
