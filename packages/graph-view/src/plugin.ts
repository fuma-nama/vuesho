import markdownIt, { type Token } from "markdown-it";
import { createCache, type AppShape, type Plugin } from "vuesho/config";
import type { Graph, Link, Node } from "./ui/components/graph-view";
import { getGraphPath } from "./route";

/** The href of each link of Markdown, as Fumadocs MDX lists them with `extractLinkReferences`. */
function collectHrefs(tokens: Token[], out: string[] = []): string[] {
  for (const token of tokens) {
    if (token.type === "link_open") {
      const href = token.attrGet("href");
      if (typeof href === "string") out.push(href);
    }

    if (token.children) collectHrefs(token.children, out);
  }

  return out;
}

/**
 * Adds the graph of the pages of each language, which `SiteGraph` of `@vuesho/graph-view/client` shows: a node for
 * each page, and a link for each link between two pages.
 */
export function graphViewPlugin<C extends AppShape = AppShape>(): Plugin<C> {
  const md = markdownIt();
  // A graph is made once per content.
  const graphs = createCache<Promise<Graph>>();

  return {
    name: "graph-view",
    theme: "@vuesho/graph-view/theme",
    components: { SiteGraph: "@vuesho/graph-view/client" },
    stylesheet: "@vuesho/graph-view/css/graph-view.css",
    routes({ createDataRoute }) {
      for (const lang of this.languages) {
        createDataRoute({
          path: getGraphPath(lang),
          render: this.getContentRender(),
          // The pages of the language as nodes, and a link from a page to each page that one of its links leads to.
          // A link is read from the Markdown of the page, as written, and leads to a page as `resolveHref()` of the
          // loader resolves it.
          load: () =>
            graphs([this.getLoader(), lang], async (): Promise<Graph> => {
              const pages = this.getPages(lang);
              const loader = this.getLoader();
              // The loader has pages that the site doesn't list, like those of page routes, which have no node.
              const listed = new Set<C["page"]>(pages);

              // Each page in the order of the pages, so the graph of the same content is the same JSON.
              const pageGraphs = await Promise.all(
                pages.map(async (page) => {
                  const [{ title, description }, text] = await Promise.all([
                    this.getPageData(page),
                    this.getPageText(page),
                  ]);
                  const node: Node = {
                    id: page.url,
                    url: page.url,
                    text: title ?? page.url,
                    description,
                  };

                  const tokens = text ? md.parse(text, {}) : [];
                  const links: Link[] = [];
                  for (const href of collectHrefs(tokens)) {
                    // Without `i18n`, the loader has no language, as `getLoader()` documents.
                    const found = loader.getPageByHref(loader.resolveHref(href, page), {
                      language: this.i18n ? lang : undefined,
                    });
                    if (found && listed.has(found.page))
                      links.push({ source: page.url, target: found.page.url });
                  }

                  return { node, links };
                }),
              );

              const nodes: Node[] = [];
              const links: Link[] = [];
              for (const graph of pageGraphs) {
                nodes.push(graph.node);
                links.push(...graph.links);
              }

              return { nodes, links };
            }),
        });
      }
    },
  };
}
