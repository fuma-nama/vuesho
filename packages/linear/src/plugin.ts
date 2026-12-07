import type { Root } from "hast";
import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import { createLinearFiles, type LinearFiles } from "./files";
import { renderDocument, uploadUrls, type DocumentLink, type RenderedDocument } from "./markdown";
import { getLinearPage, getLinearSettings } from "./source";

/** The props of the body of a Linear document, which the component `bodies.linear` of the theme receives. */
export interface LinearBodyProps {
  /** The document, as a tree of HTML. */
  tree: Root;
}

/** Declares the body that the pages of the Linear plugin have. */
export type LinearPluginTypes = { bodies: { linear: LinearBodyProps } };

/**
 * Renders the documents of every Linear source of `createLinear()`: their Markdown, with the components of the theme
 * `@vuesho/linear/theme`, and their table of contents, search data, Markdown and dates. It serves the files uploaded to
 * Linear at the route of `files` of each source.
 */
export function linearPlugin<C extends AppShape>(): Plugin<C, LinearPluginTypes> {
  const files = createCache<LinearFiles>();
  const getFiles = (ctx: Context, path: string) =>
    files([ctx, path], () => createLinearFiles(ctx, path));

  const rendered = createCache<Promise<RenderedDocument>>();
  const getRendered = (ctx: Context, page: AppShape["page"]) => {
    const ref = getLinearPage(page.data);
    if (!ref) return;

    const lang = page.locale ?? ctx.defaultLanguage;
    return rendered([ctx, ctx.getLoader(), lang, ref], async () => {
      const documents = new Map<string, DocumentLink>();
      for (const each of ctx.getPages(lang)) {
        const own = getLinearPage(each.data);
        if (own) documents.set(own.document.slugId, { url: each.url, title: each.data.title! });
      }

      const content = ref.document.content ?? "";
      const files = getFiles(ctx, ref.settings.files);
      const uploads = new Map(
        await Promise.all(
          Array.from(content.matchAll(uploadUrls), async ([, upload]) => {
            return [upload!, await files.getPath(ref, upload!)] as const;
          }),
        ),
      );

      return renderDocument(ref.settings.md, content, {
        documents,
        uploads,
        addBasePath: (path) => ctx.addBasePath(path),
        highlighter: ref.settings.highlighter,
      });
    });
  };

  return {
    name: "linear",
    theme: "@vuesho/linear/theme",
    routes({ createApi }) {
      const paths = new Set<string>();
      for (const source of this.getSources().values()) {
        const settings = getLinearSettings(source);
        if (settings) paths.add(settings.files);
      }

      for (const path of paths) createApi(getFiles(this, path).route);
    },
    async getPageBody(page) {
      const document = await getRendered(this, page);
      return document && { type: "linear", props: { tree: document.tree } };
    },
    async getPageToc(page) {
      return (await getRendered(this, page))?.toc;
    },
    async getPageStructuredData(page) {
      return (await getRendered(this, page))?.structuredData;
    },
    getPageText({ data }) {
      return getLinearPage(data)?.document.content ?? undefined;
    },
    getPageCreatedAt({ data }) {
      const ref = getLinearPage(data);
      if (ref) return new Date(ref.document.createdAt);
    },
    getPageLastModified({ data }) {
      const ref = getLinearPage(data);
      if (ref) return new Date(ref.document.updatedAt);
    },
  };
}
