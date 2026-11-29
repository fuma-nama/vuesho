/**
 * The server parts of an integration of API documents: the documents of a site by their IDs, their pages as a content
 * source, and the plugin that renders the pages, serves each document to the app and gives the Markdown of each page.
 *
 * @module
 */
import { Fragment, h, isVNode, type VNode } from "vue";
import {
  createCache,
  type AppShape,
  type Context,
  type Plugin,
  type PluginTypes,
  type Renderable,
  type StructuredData,
  type TOCEntry,
} from "vuesho/config";
import packs from "./.translations/packs.json";
import { getDocumentPage } from "./documents";
import { getDocumentDataPath } from "./data-route";

export {
  createAPIDocuments,
  type APIDocuments,
  type APIDocumentsConfig,
  type DocumentInput,
  type DynamicSourceOptions,
  type EntryPage,
  type PageEntry,
  type SourceOptions,
} from "./documents";

/** A text or a VNode is already a child of a VNode, and a component is rendered. */
const toChild = (node: Renderable): string | VNode =>
  typeof node === "string" || isVNode(node) ? node : h(node);

type Routes<C extends AppShape, T extends PluginTypes> = NonNullable<Plugin<C, T>["routes"]>;

/**
 * The plugin of an integration: it renders the pages of every source of the documents of `createAPIDocuments()` with
 * the same `name`, and serves the document of the pages of each source at the data route
 * `/_<name>/<source>/<id>.json`, or `/_<name>/<id>.json` on a site of one source. The body of a page has the props of
 * its page with `source`, which `defineDocumentPage()` reads. A data route renders like the pages of the sources, on
 * demand for a dynamic source.
 */
export function apiDocumentsPlugin<
  C extends AppShape,
  T extends PluginTypes,
  Doc,
  Props extends object,
  Meta extends object,
>({
  name,
  data,
  badge,
  staticData,
  text,
  translations,
  routes,
  ...plugin
}: Pick<Plugin<C, T>, "theme" | "stylesheet"> & {
  /** The name of the integration, as `createAPIDocuments()` has it. */
  name: string;
  /** The texts of the UI of the integration by language tag, which join those of `@vuesho/api-docs`. */
  translations: Record<string, Record<string, string>>;
  /**
   * The value of the data route of a document, made once for each document of a source. `pages` are the pages of the
   * document in the source, each with its path in the site without the prefix of a language.
   */
  data: (
    this: Context<C>,
    id: string,
    document: Doc,
    pages: { path: string; props: Props }[],
  ) => Promise<object>;
  /** The badge of a page in the page tree, from the `meta` of its page. A deprecated page has a line through it. */
  badge?: (this: { texts: Record<string, string> }, meta: Meta) => VNode | undefined;
  /** The table of contents and the search data of a page, made once for each page. */
  staticData: (props: Props, document: Doc) => { toc: TOCEntry[]; structuredData: StructuredData };
  /** The Markdown of a page. */
  text: (props: Props, document: Doc) => string;
  /**
   * Creates the routes of the integration, like a proxy. `documents` gives the documents of the pages of every source,
   * as the content of the request reads them.
   */
  routes?: (
    this: Context<C>,
    fns: Parameters<Routes<C, T>>[0],
    documents: () => Doc[],
  ) => ReturnType<Routes<C, T>>;
}): Plugin<C, T> {
  const getPage = (data: object) => getDocumentPage<Doc, Props, Meta>(name, data);
  /** The value of the data route of each document of a source, made once. */
  const documentData = createCache<Promise<object>>();
  const staticDataCache = createCache<ReturnType<typeof staticData>>();
  const getPageStaticData = (data: object) => {
    const ref = getPage(data);
    return ref && staticDataCache([ref], () => staticData(ref.props, ref.document));
  };

  return {
    ...plugin,
    name,
    translations: Object.fromEntries(
      Object.entries(translations).map(([tag, texts]) => [
        tag,
        { ...(packs as Record<string, object>)[tag], ...texts },
      ]),
    ) as Plugin<C, T>["translations"],
    transformPageTree: badge && {
      file(node, filePath) {
        const file = filePath ? this.storage.read(filePath) : undefined;
        const meta = file?.format === "page" ? getPage(file.data)?.meta : undefined;
        if (!meta) return node;

        if ((meta as { deprecated?: boolean }).deprecated) {
          node.name = h("span", { class: "fd-page-tree-item-name line-through" }, [
            toChild(node.name),
          ]);
        }

        const label = badge.call({ texts: this.texts as Record<string, string> }, meta);
        if (label) node.name = h(Fragment, [toChild(node.name), " ", label]);

        return node;
      },
    },
    async routes(fns) {
      const sources = new Set<C["source"]>();
      for (const page of this.getPages()) {
        if (getPage(page.data)) sources.add(page.type);
      }

      // A dynamic source can have no page of the integration yet when the site starts, so without one the route
      // renders as every source does.
      const render = this.getContentRender(sources.size > 0 ? [...sources] : undefined);

      fns.createDataRoute({
        // The key of the source of a document, which a site of one source has none of, then the ID of the document.
        path: `/_${name}/[...path].json`,
        render,
        // The params of the data route of each document of a source, each once.
        staticParams:
          render === "static"
            ? () => {
                const params = new Map<string, { path: string[] }>();
                for (const page of this.getPages()) {
                  const ref = getPage(page.data);
                  const path = ref && [...(page.type?.split("/") ?? []), ref.id];
                  if (path) params.set(path.join("/"), { path });
                }

                return [...params.values()];
              }
            : undefined,
        // Every page that renders it reads one fetch of it.
        shared: true,
        // The value of the data route of the document of the source, or none when no page of the source has it.
        load: ({ params }) => {
          const path = params.path as string[];
          const source = path.length > 1 ? path.slice(0, -1).join("/") : undefined;
          const id = path.at(-1)!;

          // A page of a source is in every language, at its path behind the prefix of the language.
          let document: Doc | undefined;
          const pages: { path: string; props: Props }[] = [];

          for (const page of this.getPages(this.defaultLanguage)) {
            const ref = page.type === source ? getPage(page.data) : undefined;
            if (ref?.id !== id) continue;

            document ??= ref.document;
            pages.push({ path: `/${page.slugs.join("/")}`, props: ref.props });
          }

          if (document === undefined) return;
          const found = document;
          return documentData([found, source], () => data.call(this, id, found, pages));
        },
      });

      // The documents of the pages, each once.
      const listDocuments = () => {
        const documents = new Set<Doc>();
        for (const page of this.getPages()) {
          const own = getPage(page.data)?.document;
          if (own) documents.add(own);
        }

        return [...documents];
      };
      await routes?.call(this, fns, listDocuments);
    },
    // The local files of the documents, which a built server reads again when its sources load them.
    serverFiles() {
      const files = new Set<string>();
      for (const page of this.getPages()) {
        for (const file of getPage(page.data)?.files ?? []) files.add(file);
      }
      return [...files];
    },
    transformPage(data, { page }) {
      const ref = page && getPage(page.data);
      if (!ref) return;

      const route = getDocumentDataPath(name, page.type, ref.id);
      return { dataRoutes: [...(data.dataRoutes ?? []), route] } as never;
    },
    getPageBody(page) {
      const ref = getPage(page.data);
      if (ref) return { type: name, props: { ...ref.props, source: page.type } } as never;
    },
    getPageToc: ({ data }) => getPageStaticData(data)?.toc,
    getPageStructuredData: ({ data }) => getPageStaticData(data)?.structuredData,
    getPageText({ data }) {
      const ref = getPage(data);
      if (ref) return text(ref.props, ref.document);
    },
  };
}
