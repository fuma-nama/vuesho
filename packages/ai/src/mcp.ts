import {
  createMcpHandler,
  McpServer,
  type Implementation,
  type RegisteredTool,
} from "@modelcontextprotocol/server";
import type { AppShape, Context, Plugin } from "vuesho/config";
import { z } from "zod";
import { createAgentPages, type AgentPagesOptions } from "./pages";

/** The options of `mcpPlugin()`. */
export interface McpPluginOptions<C extends AppShape = AppShape> extends AgentPagesOptions<C> {
  /** The endpoint's path. @defaultValue "/mcp" */
  path?: string;
  /** The name and version the server reports to clients. @defaultValue the name of the site, and "1.0.0" */
  server?: Partial<Implementation>;
  /**
   * Registers the site's tools on the server for each request, with the site context as `this`. `builtIn` holds the
   * built-in tools: `update()` changes one, like the `search` callback, and `remove()` drops it.
   */
  tools?: (
    this: Context<C>,
    server: McpServer,
    builtIn: Record<"search" | "list_pages" | "get_page", RegisteredTool>,
  ) => void | Promise<void>;
}

/**
 * An MCP server over streamable HTTP at `path`, stateless, with the tools `search`, `list_pages` and `get_page`, which
 * read the pages and the documents of `filter` and `getDocument`. The search is the package's own, over the documents
 * that `get_page` returns.
 */
export function mcpPlugin<C extends AppShape = AppShape>(
  options: McpPluginOptions<NoInfer<C>> = {},
): Plugin<C> {
  const { path = "/mcp", server: info, tools } = options;
  const pages = createAgentPages(options);

  return {
    name: "ai:mcp",
    configure() {
      return pages.check(this);
    },
    routes({ createApi }) {
      const languages = this.languages as [C["lang"], ...C["lang"][]];
      const lang = z
        .enum(languages)
        .optional()
        .describe(`the language, one of the site's, ${this.defaultLanguage} by default`);
      const readOnly = { readOnlyHint: true, openWorldHint: false };

      const handler = createMcpHandler(async () => {
        const server = new McpServer(
          {
            ...info,
            name: info?.name ?? this.site.name ?? "docs",
            version: info?.version ?? "1.0.0",
          },
          // The tools never change, and a stream to watch them would hold a serverless function open.
          { capabilities: { tools: { listChanged: false } } },
        );

        const search = server.registerTool(
          "search",
          {
            title: "Search",
            description:
              "Search the docs: the pages that match, with their URLs, titles and descriptions, as JSON",
            inputSchema: z.object({
              query: z.string().describe("the search query"),
              limit: z.int().min(1).max(100).optional().describe("the most results, 10 by default"),
              lang,
            }),
            annotations: readOnly,
          },
          async ({ query, limit = 10, lang }) => {
            const results = await pages.search(this, query, { lang, limit });
            return { content: [{ type: "text", text: JSON.stringify(results) }] };
          },
        );

        const listPages = server.registerTool(
          "list_pages",
          {
            title: "List Pages",
            description: "List the docs pages, with their URLs and descriptions",
            inputSchema: z.object({ lang }),
            annotations: readOnly,
          },
          async ({ lang }) => {
            const list = await pages.list(this, lang ?? this.defaultLanguage);
            return { content: [{ type: "text", text: list }] };
          },
        );

        const getPage = server.registerTool(
          "get_page",
          {
            title: "Get Page",
            description: "Get the Markdown of a docs page by its URL",
            inputSchema: z.object({ url: z.string().describe("the URL or the path of the page") }),
            annotations: readOnly,
          },
          async ({ url }) => {
            const document = await pages.read(this, url);
            if (!document) {
              return { content: [{ type: "text", text: `page not found: ${url}` }], isError: true };
            }

            return { content: [{ type: "text", text: document.content }] };
          },
        );

        await tools?.call(this, server, { search, list_pages: listPages, get_page: getPage });

        return server;
      });
      this.signal.addEventListener("abort", () => void handler.close(), { once: true });

      createApi({ path, ALL: (request) => handler.fetch(request) });
    },
  };
}
