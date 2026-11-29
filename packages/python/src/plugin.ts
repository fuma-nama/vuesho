import type { Root } from "hast";
import { Fragment, h, isVNode } from "vue";
import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import { getPythonPage, type RenderedPage } from "./source";
import { badgeVariants } from "./ui/badge";

/**
 * Renders the pages of the sources of `createPython()`, with the body `python` of its theme, and adds a `module` or
 * `class` badge after the name of each page in the page tree, as the loader plugin of `fumadocs-python` does.
 */
export function pythonPlugin<C extends AppShape>(): Plugin<
  C,
  { bodies: { python: { tree: Root; highlighted: Record<string, Root> } } }
> {
  // A page renders once per start of the site, which has its own base path, and per language, whose pages it links.
  const renderedPages = createCache<Promise<RenderedPage>>();
  const getRenderedPage = (ctx: Context, page: AppShape["page"]) => {
    const python = getPythonPage(page);
    return (
      python && renderedPages([python, ctx, page.locale ?? ""], () => python.render(ctx, page))
    );
  };

  return {
    name: "python",
    theme: "@vuesho/python/theme",
    stylesheet: "@vuesho/python/css/python.css",
    // The JSON of each source, which a built server reads again when the source loads it.
    serverFiles() {
      return [...new Set(this.getPages().flatMap((page) => getPythonPage(page)?.file ?? []))];
    },
    async getPageBody(page) {
      const python = await getRenderedPage(this, page);
      return (
        python && { type: "python", props: { tree: python.tree, highlighted: python.highlighted } }
      );
    },
    async getPageToc(page) {
      return (await getRenderedPage(this, page))?.toc;
    },
    async getPageStructuredData(page) {
      return (await getRenderedPage(this, page))?.structuredData;
    },
    getPageText: (page) => getPythonPage(page)?.markdown(),
    transformPageTree: {
      file(node, filePath) {
        // A folder takes its name from its index page, which stays plain.
        if (!filePath || filePath.endsWith("/index.md")) return node;

        const file = this.storage.read(filePath);
        const python = file?.format === "page" ? getPythonPage(file) : undefined;
        if (!python) return node;

        const badgeClass = `${badgeVariants({ color: python.kind })} ms-auto py-0 text-nowrap`;
        const badge = h("span", { class: badgeClass }, python.kind);
        // A text or a VNode is already a child of a VNode, and a component is rendered.
        const name = typeof node.name === "string" || isVNode(node.name) ? node.name : h(node.name);
        node.name = h(Fragment, [name, " ", badge]);

        return node;
      },
    },
  };
}
