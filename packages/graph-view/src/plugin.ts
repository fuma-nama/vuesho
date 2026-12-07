import markdownIt, { type Token } from "markdown-it";
import { createCache, type AppShape, type Plugin } from "vuesho/config";
import type { Graph, Link, Node } from "./ui/components/graph-view";
import { getGraphPath } from "./route";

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
          load: () =>
            graphs([this.getLoader(), lang], async (): Promise<Graph> => {
              const pages = this.getPages(lang);
              const loader = this.getLoader();
              const listedPages = new Set<C["page"]>(pages);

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
                    if (found && listedPages.has(found.page)) {
                      links.push({ source: page.url, target: found.page.url });
                    }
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
