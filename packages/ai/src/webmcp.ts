import type { AppShape, Plugin } from "vuesho/config";
import { createIndexRoutes, getIndexValues } from "vuesho/search";
import { createAgentPages, listMarkdownPages } from "./pages";
import { toSortedResults } from "./search";
import { SEARCH_PATH, WEBMCP_DATA, type WebMCPData } from "./paths";

/**
 * Registers the WebMCP tools `search_docs`, `read_page` and `open_page` on every page. On a static site, `search_docs`
 * searches the index of the language, which the build writes, and on demand it searches on the server. `read_page`
 * reads the pages with a Markdown version. The tools read `/_ai/webmcp.json` when an agent calls them.
 */
export function webmcpPlugin<C extends AppShape = AppShape>(): Plugin<C> {
  // `read_page` fetches the Markdown of a page in the browser, so the tools read the pages with a Markdown version, by
  // the default options of the other AI plugins.
  const pages = createAgentPages<C>();

  return {
    name: "ai:webmcp",
    theme: "@vuesho/ai/theme/webmcp",
    configure() {
      return pages.check(this);
    },
    routes(fns) {
      const render = this.getContentRender();
      const options = { path: SEARCH_PATH, render };

      fns.createApi({
        path: WEBMCP_DATA,
        render,
        GET: async () => {
          const links = await Promise.all(
            this.languages.map((lang) => listMarkdownPages(this, lang)),
          );
          const data: WebMCPData = {
            index: getIndexValues(this, options),
            pages: links.flat(),
          };
          return Response.json(data);
        },
      });

      // The index of the pages agents read, which the MCP server and the chat search too with their default options,
      // rather than the indexes of the site's search.
      createIndexRoutes(this, fns, options, (_, { lang }) => ({
        search: async (query, { limit }) =>
          toSortedResults(await pages.search(this, query, { lang, limit })),
        export: () => pages.exportIndex(this, lang),
      }));
    },
  };
}
