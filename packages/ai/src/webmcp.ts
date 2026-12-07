import type { AppShape, Plugin } from "vuesho/config";
import { createIndexRoutes, getIndexValues } from "vuesho/search";
import { createAgentPages, listMarkdownPages } from "./pages";
import { toSortedResults } from "./search";
import { PAGE_LISTS_PATH, SEARCH_PATH, WEBMCP_DATA, type WebMCPData } from "./paths";

/**
 * Registers the WebMCP tools `search_docs`, `list_pages`, `read_page` and `open_page` on every page. `read_page` reads
 * the pages with a Markdown version.
 */
export function webmcpPlugin<C extends AppShape = AppShape>(): Plugin<C> {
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

          const data: WebMCPData = { index: getIndexValues(this, options), pages: links.flat() };
          return Response.json(data);
        },
      });

      for (const lang of this.languages) {
        fns.createApi({
          path: `${PAGE_LISTS_PATH}/${lang}.md`,
          render,
          GET: async () =>
            new Response(await pages.list(this, lang), {
              headers: { "Content-Type": "text/markdown; charset=utf-8" },
            }),
        });
      }

      createIndexRoutes(this, fns, options, (_, { lang }) => ({
        search: async (query, { limit }) =>
          toSortedResults(await pages.search(this, query, { lang, limit })),
        export: () => pages.exportIndex(this, lang),
      }));
    },
  };
}
