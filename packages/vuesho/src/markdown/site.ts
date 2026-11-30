import { createSSRApp, defineComponent, h, provide, type VNode } from "vue";
import { renderToString } from "vue/server-renderer";
import { createHighlighter, type Highlighter } from "../highlight/highlighter";
import { contentKey } from "../app/outputs";
import { linksKey } from "../app/composables";
import type { Load } from "../app/data-routes";
import { toPageDataPath } from "../pages/app-data";
import { toSiteUrl } from "../routes/paths";
import { getCurrentRequest } from "../site/content";
import { getRunningContext, getRuntime, type Context } from "../site/context";
import { getErrorDetail, toDate, VueshoError } from "../site/error";
import type { AppShape, Plugin } from "../site/plugin";
import type { StructuredData, TOCEntry } from "../site/types";
import { joinExtensions, mergeExtensions, type JoinedExtension } from "./plugins";
import { camelize } from "../vue-template";
import {
  renderMarkdown,
  readRender,
  renderStructuredData,
  type OutputScope,
  type PageModule,
  type Rendered,
} from "./outputs-server";
import { createCache } from "../site/cache";

/** The module of a page of a collection, which the data of the page holds under a symbol, so it stays on the server. */
export interface ModuleRef {
  file: string;
  load: () => Promise<PageModule>;
}

export const moduleKey: unique symbol = Symbol("vuesho:module");

const readModuleRef = (page: AppShape["page"]) =>
  (page.data as { [moduleKey]?: ModuleRef })[moduleKey];

/**
 * The props of a page: its params, with the custom props of `getPage()`, as the template reads them, so the prop
 * `my-param` is `myParam`.
 */
function readPageProps(page: AppShape["page"] & { props?: Record<string, unknown> }) {
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(page.params ?? {})) props[camelize(key)] = value;
  for (const [key, value] of Object.entries(page.props ?? {})) props[camelize(key)] = value;

  return props;
}

interface Reads {
  request: boolean;
}

export interface Outputs {
  toc: TOCEntry[];
  headingIds: Record<string, string[]>;
  readMarkdown: () => Promise<string>;
  readStructuredData: () => Promise<StructuredData>;
}

const kept = createCache<Promise<Outputs | undefined>>();

// The outputs of a page that read nothing of the request, which every request shares, cached per start of the site,
// render and props.
const shared = createCache<{ outputs?: Outputs }>();

// Defined outside `loadOutputs()` on purpose: in V8, the closures created in one function call share a single scope
// with every variable any of them uses, so closures created there would keep the page's render, with its vnodes, alive
// for as long as the outputs are cached.
const createWrittenOutputs = (
  { toc, headingIds }: Rendered,
  markdown: string,
  structuredData: StructuredData,
): Outputs => ({
  toc,
  headingIds,
  readMarkdown: async () => markdown,
  readStructuredData: async () => structuredData,
});

const createRenderError = (page: AppShape["page"], error: unknown) =>
  new VueshoError(
    `The outputs of the page "${page.url}" failed to render: ${getErrorDetail(error)}`,
    {
      cause: error,
    },
  );

async function loadOutputs(ctx: Context, page: AppShape["page"]): Promise<Outputs | undefined> {
  const mod = await readModuleRef(page)?.load();
  if (!mod?.outputs) return;

  const props = JSON.stringify(readPageProps(page));
  const request = getCurrentRequest();
  const runtime = getRuntime(ctx);
  const { render } = runtime.env;

  // The module and the render are keys of both, so an edit of the page or of a component in development renders it
  // again.
  const common = request && shared([ctx.getLoader(), mod, render, page, props], () => ({}));
  if (common?.outputs) return common.outputs;

  return kept([ctx.getLoader(), mod, render, request, page, props], async () => {
    const content = await runtime.pages.loadContentWithoutOutputs(page);
    const reads: Reads = { request: false };

    const scope: OutputScope = {
      page: { url: page.url, params: page.params ?? {}, data: page.data },
      runtime,
      async readData(path) {
        const { value, requested } = await runtime.routes.readData(path, request);
        if (requested) reads.request = true;
        return value;
      },
    };

    // Render the outputs component of the page in the app at its URL, as the page renders there, and read the
    // vnodes it rendered. The app shows `content`, the page without its outputs, so a component of the page that
    // reads it renders as it does in the page. Without an app, like a test of the routes of a site, it renders in
    // an app of its own.
    const outputs = mod.outputs!;
    let rendered: Rendered;

    try {
      let vnodes: VNode[] | undefined;
      const links = content.kind === "content" ? content.links : undefined;
      const root = defineComponent({
        name: "PageOutputs",
        setup() {
          provide(contentKey, (given) => {
            vnodes = given;
          });
          if (links) provide(linksKey, links);

          return () => h(outputs, readPageProps(page));
        },
      });

      if (render) {
        // The app reads the page without its outputs, and the data routes as the outputs read them.
        const pagePath = toPageDataPath(page.url);
        const load = Object.assign(
          async (path: string) => (path === pagePath ? content : scope.readData(path)),
          {
            peek: () => undefined,
            forget() {},
            canAnswer: async () => true,
          },
        ) as Load;

        await render({
          ctx,
          url: toSiteUrl(ctx.base, page.url, runtime.trailingSlash),
          path: page.url,
          lang: ctx.getLanguage(page.url),
          load,
          root,
        });
      } else {
        await renderToString(createSSRApp(root));
      }

      if (!vnodes) {
        throw new VueshoError(
          `The outputs of the page "${page.url}" rendered nothing: the site's \`render\` renders the root it receives.`,
        );
      }

      rendered = readRender(vnodes, mod.slug);
    } catch (error) {
      throw createRenderError(page, error);
    }

    const write = <T>(writer: (rendered: Rendered, scope: OutputScope) => Promise<T>) =>
      writer(rendered, scope).catch((error: unknown) => {
        throw createRenderError(page, error);
      });

    // Outputs that read no value of the request are the same for every request, so both are written at once, the
    // vnodes of the render go, and every request of the start of the site reads them, as the build does. A request
    // whose render read its values writes only what it reads, like the HTML of a page, which reads the ids alone.
    // The forms of components read outputs too, like the render.
    if (!reads.request) {
      const [markdown, structuredData] = await Promise.all([
        write(renderMarkdown),
        write(renderStructuredData),
      ]);

      const outputs = createWrittenOutputs(rendered, markdown, structuredData);

      // Writing the forms can read the request too, which keeps the outputs to this request.
      if (common && !reads.request) common.outputs = outputs;
      return outputs;
    }

    let markdown: Promise<string> | undefined;
    let structuredData: Promise<StructuredData> | undefined;

    return {
      toc: rendered.toc,
      headingIds: rendered.headingIds,
      readMarkdown() {
        markdown ??= write(renderMarkdown);
        return markdown;
      },
      readStructuredData() {
        structuredData ??= write(renderStructuredData);
        return structuredData;
      },
    };
  });
}

export async function loadHeadingIds(ctx: Context, page: AppShape["page"]) {
  const ref = readModuleRef(page);
  if (!ref || (await ref.load()).toc) return;

  const ids = (await loadOutputs(ctx, page))?.headingIds;
  return ids && Object.keys(ids).length > 0 ? ids : undefined;
}

/**
 * The components that every page has, the exports of `vuesho/components`: the elements of Markdown as `mdx.tsx` of
 * Fumadocs UI maps them, and its components of content.
 */
const BUILT_IN_COMPONENTS = [
  ..."a img table pre h1 h2 h3 h4 h5 h6".split(" "),
  ..."Accordion Accordions Callout CalloutContainer CalloutDescription CalloutTitle Card Cards".split(
    " ",
  ),
  ..."CodeBlockTab CodeBlockTabs CodeBlockTabsList CodeBlockTabsTrigger File Files Folder".split(
    " ",
  ),
  ..."ImageZoom InlineTOC Step Steps Tab Tabs TabsContent TabsList TabsTrigger TypeTable".split(
    " ",
  ),
];

export function markdownPlugin(): Plugin<AppShape> {
  return {
    name: "core:markdown",
    components: Object.fromEntries(BUILT_IN_COMPONENTS.map((name) => [name, "vuesho/components"])),
    getPageBody(page) {
      const ref = readModuleRef(page);
      return ref && { file: ref.file, load: ref.load };
    },
    // A page whose headings all have their ids from the compile has the table of contents of the compile, so the HTML of
    // a page renders it alone.
    async getPageToc(page) {
      const ref = readModuleRef(page);
      if (!ref) return;

      return (await ref.load()).toc ?? (await loadOutputs(this, page))?.toc;
    },
    async getPageStructuredData(page) {
      return (await loadOutputs(this, page))?.readStructuredData();
    },
    async getPageText(page) {
      return (await loadOutputs(this, page))?.readMarkdown();
    },
    // The fields of the page data that rules of the page's Markdown give. The page compiles for them only when a plugin
    // names one, so a site without such a rule compiles no page for its page data, like for the sitemap.
    async transformPage(_data, { page }) {
      const ref = page && readModuleRef(page);
      if (!ref || !getRuntime(this).plugins.some((plugin) => plugin.pageData?.length)) return;
      return (await ref.load()).pageData;
    },
    // The date of the last commit of the file, which the collection gives its data with `lastModified: true`.
    getPageLastModified(page) {
      const { lastModified } = page.data as { lastModified?: unknown };
      return readModuleRef(page) && lastModified instanceof Date ? lastModified : undefined;
    },
    getPageCreatedAt(page) {
      // The `date` of a page's data, a `Date` from Vuesho's schemas or a string from a site's.
      const { date } = page.data as { date?: Date | string };
      if (!readModuleRef(page) || date === undefined) return;
      return toDate(date, `The page "${page.path}"`);
    },
  };
}

// Per start of the site, so each start calls `markdown` of its plugins once.
const extensions = createCache<Promise<JoinedExtension>>();

const highlighters = createCache<Promise<Highlighter>>();

export function getSiteHighlighter(): Promise<Highlighter> | undefined {
  const ctx = getRunningContext();
  if (!ctx) return;
  return highlighters([ctx], async () => {
    const extension = await extensions([ctx], async () =>
      joinExtensions(
        await Promise.all(getRuntime(ctx).plugins.map((plugin) => plugin.markdown?.())),
      ),
    );

    const highlight = mergeExtensions(extension, ctx.markdown)?.highlight ?? {};
    return createHighlighter(highlight, highlight.transformers ?? []);
  });
}
