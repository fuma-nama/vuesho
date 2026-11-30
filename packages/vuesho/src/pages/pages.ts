import { AsyncLocalStorage } from "node:async_hooks";
import { relative, sep } from "node:path";
import {
  collectNavigationFiles,
  PRIVATE_MODULES,
  parsePageChunkFile,
  parsePrivateModuleKey,
  formatPrivateModuleUrl,
} from "../assets/client-build";
import { createSiteI18n } from "../i18n/i18n";
import { renderPageForm } from "../markdown/outputs-server";
import { loadHeadingIds, moduleKey, type ModuleRef } from "../markdown/site";
import { normalizeUrlPath } from "../routes/paths";
import {
  matchRoute,
  respondNotFound,
  toNotFoundPath,
  type Entry,
  type Routes,
} from "../routes/routes";
import { createCache } from "../site/cache";
import { getRuntime, type Context, type SiteEnv } from "../site/context";
import { VueshoError } from "../site/error";
import { mergeHead, addBaseToTags } from "../site/head";
import type { ConfigOptions } from "../site/site";
import type {
  AnyPlugin,
  ContentHooks,
  HeadEnv,
  PageEnv,
  PageRoute,
  PageRouteEnv,
  Plugin,
} from "../site/plugin";
import type {
  Page,
  PageBodyContent,
  PageContent,
  PageData,
  RouteParams,
  SerializedPageTree,
} from "../site/types";
import {
  PAGE_DATA_ROUTE,
  toPageDataParam,
  parsePageDataParam,
  toSiteDataPath,
  type SiteData,
} from "./app-data";
import { serializeLayoutProps, serializePageData, serializePageTree, toJson } from "./serialize";

// The modules of pages that a response uses, which the build records for each file it writes.
const usedModules = new AsyncLocalStorage<Set<string>>();

export const recordModules = <T>(modules: Set<string>, run: () => Promise<T>) =>
  usedModules.run(modules, run);

const toText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : undefined;

export type Pages = ReturnType<typeof createPages>;

export function createPages({
  ctx,
  plugins,
  routes,
  head: ofSite,
  env,
}: {
  ctx: Context;
  plugins: readonly AnyPlugin[];
  routes: Routes;
  head: ConfigOptions["head"];
  // Its head and browser build are read at render time, since a new evaluation of the server replaces them.
  env: Pick<SiteEnv, "head" | "assets">;
}) {
  /** The result of the latest plugin whose content hook `name` gives one for the page. */
  async function fromLatestPlugin<K extends keyof ContentHooks>(
    name: K,
    page: Page,
  ): Promise<Awaited<ReturnType<NonNullable<ContentHooks[K]>>> | undefined> {
    for (let i = plugins.length - 1; i >= 0; i--) {
      const hook = plugins[i]![name] as ((page: Page) => unknown) | undefined;
      const out = await hook?.call(ctx, page);
      if (out !== undefined) return out as never;
    }
  }

  // A page of a collection has its file from the root of the project, which a built server keeps, without the query of
  // its module, and a page of a source read at runtime, like a folder of Markdown, its path from where the server runs.
  function getPageFile(page: Page): string | undefined {
    const ref = (page.data as { [moduleKey]?: ModuleRef })[moduleKey];
    if (ref || page.absolutePath === undefined) return ref?.file.split("?")[0];

    return relative(process.cwd(), page.absolutePath).split(sep).join("/");
  }

  // The pages of each file, built once per version of the content, which the loader is a new object for.
  const byFiles = createCache<Map<string, Page[]>>();

  async function transformPage(data: PageData, env: PageEnv): Promise<PageData> {
    const defined: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) if (value !== undefined) defined[key] = value;

    let out: PageData = Object.freeze(defined);

    // Plugins run in order, each on the data the one before returned, so a later plugin's field wins.
    for (const plugin of plugins) {
      const changed = await plugin.transformPage?.call(ctx, out, env);
      if (changed) out = Object.freeze({ ...out, ...changed });
    }

    return out;
  }

  function loadRouteData(
    route: PageRoute,
    path: string,
    own: Partial<PageData>,
  ): Promise<PageData> {
    const notFoundPage = route.path === toNotFoundPath(ctx, route.lang);

    return transformPage(
      { ...route.data, ...own, ...(notFoundPage && { noindex: true }) },
      { route, path, lang: route.lang },
    );
  }

  // By key, the site's head wins over those of plugins, where a later plugin wins, which win over the theme's.
  async function collectHead(
    page: PageEnv,
    pageData: PageData,
  ): Promise<Pick<PageContent, "head">> {
    const at = { ...page, pageData };
    const [own, ...ofPlugins] = await Promise.all([
      typeof ofSite === "function" ? ofSite.call(ctx, at) : ofSite,
      ...plugins.map((plugin) => plugin.head?.call(ctx, at)),
    ]);

    // A later list wins by key. The theme runs in Vite, so the URLs of its tags have the base path already.
    const tags = mergeHead(
      env.head ?? [],
      ...[...ofPlugins, own].map((list) => addBaseToTags(list, ctx.base)),
    );

    return tags.length > 0 ? { head: tags } : {};
  }

  // With `outputs`, the content has the ids of the headings that the render of the page's outputs gives. That render
  // reads the content with `outputs: false`.
  async function resolveBodyContent(
    page: Page,
    owner: string,
    outputs = true,
  ): Promise<PageBodyContent> {
    const body = await ctx.getPageBody(page);
    const mod = body && "load" in body ? await body.load() : undefined;

    // A link to a file leads to its page in the language of the linking page, which may show the fallback language,
    // and for a dynamic file, to the page with the linking page's params. A file in two collections leads to its page
    // in the source of the linking page first. A link to no page stays as written.
    let links: Record<string, string> | undefined;

    if (mod?.links?.length) {
      links = {};

      const version = ctx.getLoader();
      const pagesOfFiles = byFiles([version], () => {
        const out = new Map<string, Page[]>();

        for (const each of version.getPages()) {
          const own = getPageFile(each);
          if (own === undefined) continue;

          const ofFile = out.get(own);
          if (ofFile) ofFile.push(each);
          else out.set(own, [each]);
        }

        return out;
      });

      for (const key of mod.links) {
        const [file, hash] = key.split("#", 2);

        // A page of the file in the language of the linking page, with its params, and of its type if one is.
        let found: Page | undefined;

        for (const other of pagesOfFiles.get(file ?? "") ?? []) {
          if (other.locale !== page.locale) continue;
          const params = Object.entries(other.params ?? {});
          if (!params.every(([name, value]) => page.params?.[name] === value)) continue;

          found ??= other;
          if (other.type === page.type) {
            found = other;
            break;
          }
        }

        if (found) links[key] = hash === undefined ? found.url : `${found.url}#${hash}`;
      }
    }

    const imageSizes = mod?.imageSizes;
    const headingIds = outputs ? await loadHeadingIds(ctx, page) : undefined;

    let sent: PageBodyContent["body"];
    if (body && "props" in body) {
      sent = { type: body.type, props: await toJson(body.props, owner, "body.props") };
    } else if (body && "file" in body) {
      const build = env.assets;
      const files = await build?.getModuleFiles(body.file);
      if (!build || files === undefined) {
        throw new VueshoError(
          `The browser build has no module for the page "${body.file}": build the app and the server together.`,
        );
      }

      usedModules.getStore()?.add(body.file);

      // A page imports a chunk that the build kept private from a URL that names the page.
      const file = files.private && parsePageChunkFile(files.url);
      const module = file ? formatPrivateModuleUrl(ctx.base, page.url, file) : files.url;
      const { css, js } = await collectNavigationFiles(build, files, module);

      sent = {
        module,
        file: body.file,
        load: body.load,
        ...(css.length > 0 && { css }),
        ...(js.length > 0 && { js }),
      };
    } else sent = body;

    return {
      url: page.url,
      params: page.params ?? {},
      ...(sent && { body: sent }),
      ...(links && { links }),
      ...(imageSizes && { imageSizes }),
      ...(headingIds && { headingIds }),
    };
  }

  async function loadContentPage(page: Page, env: PageEnv, outputs = true): Promise<PageContent> {
    const owner = `The page "${page.url}"`;
    const [content, pageData, toc] = await Promise.all([
      resolveBodyContent(page, owner, outputs),
      ctx.getPageData(page),
      outputs ? ctx.getPageToc(page) : undefined,
    ]);

    const { body, links, imageSizes, headingIds, params } = content;

    return {
      url: page.url,
      kind: "content",
      type: page.type,
      params,
      data: await serializePageData(page.data, owner),
      pageData: await toJson<PageData>(pageData, owner, "pageData"),
      toc: toc ?? [],
      ...(body && { body }),
      ...(links && { links }),
      ...(imageSizes && { imageSizes }),
      ...(headingIds && { headingIds }),
      // The render of a page's outputs reads no head.
      ...(outputs && (await collectHead(env, pageData))),
    };
  }

  // A page of a page route, or none for a 404. A page read for its data alone, like for its Markdown, has no head and
  // leaves out the content of other pages, which only its component renders.
  async function loadRoutePage(
    entry: Entry,
    env: PageEnv & { route: PageRoute },
    params: RouteParams,
    request: Request | undefined,
    whole: boolean,
  ): Promise<PageContent | undefined> {
    const { route, path: url } = env;
    const info = entry.info!;
    const at: PageRouteEnv = { params, lang: route.lang, request };

    // A function that returns `undefined` means a 404.
    const [own, view, props, contentOf] = await Promise.all([
      info.data ? info.data(at) : {},
      info.view?.(at),
      info.props ? info.props(at) : {},
      whole ? info.contentOf?.(at) : undefined,
    ]);

    if (own === undefined || (info.kind === "view" && !view) || props === undefined) {
      // A page the build generates can't be a 404.
      if (route.render === "static" && routes.findListed(url)?.entry === entry) {
        throw new VueshoError(
          `${entry.owner} returns nothing for "${url}", which its \`staticParams\` list: return its page, or leave its params out.`,
        );
      }

      return;
    }

    const pageData = await loadRouteData(route, url, own);
    const owner = `The page "${url}"`;
    const serializedData = await toJson<PageData>(pageData, owner, "pageData");
    const head = whole ? await collectHead(env, pageData) : undefined;

    // The content of the other pages that the page shows, by key.
    let shown: Record<string, PageBodyContent> | undefined;
    if (contentOf) {
      const entries = await Promise.all(
        Object.entries(contentOf).map(async ([key, other]) => {
          const content = await resolveBodyContent(
            other,
            `The content "${key}" of the page "${url}"`,
          );
          return [key, content] as const;
        }),
      );
      shown = Object.fromEntries(entries);
    }

    const page = { url, pageData: serializedData, ...head, ...(shown && { contentOf: shown }) };

    if (info.kind === "custom") {
      if (typeof props !== "object" || props === null || Array.isArray(props)) {
        throw new VueshoError(
          `${entry.owner} returns ${JSON.stringify(props)} from \`props\` for "${url}": \`props\` of \`definePage()\` returns an object of props by name, like \`{ posts }\`, or \`undefined\` for no page there.`,
        );
      }

      return {
        ...page,
        kind: "custom",
        route: info.record!,
        params,
        props: await toJson(props, owner, "props"),
      };
    }

    if (!view) return { ...page, kind: "not-found" };

    return {
      ...page,
      kind: "view",
      type: view.type,
      params,
      props: await toJson(view.props, owner, "props"),
    };
  }

  // The title comes first, so the Markdown is never empty.
  async function composeMarkdown(env: HeadEnv, text: string | undefined): Promise<string> {
    text = text?.trim() || undefined;

    const { title, description } = env.pageData;
    let markdown = [`# ${title ?? env.path}`, description, text].filter(Boolean).join("\n\n");

    for (const plugin of plugins) {
      const changed = await plugin.transformPageMarkdown?.call(ctx, markdown, { ...env, text });
      if (changed !== undefined) markdown = changed;
    }

    return markdown;
  }

  /**
   * The page at a URL as hooks receive it, its content page or a page of its page route, whose data, content and
   * Markdown are read when asked, or none. A page of a route reads the request only where it renders on demand, since
   * only there does its function tell whether a page is there, and the build generates the others, so their data is
   * read alone.
   */
  function resolvePage(path: string, request?: Request) {
    const url = normalizeUrlPath(path);
    const found = routes.resolve(url);
    if (!found) return;

    if (found.page) {
      const { page } = found;
      const env: PageEnv = { page, path: url, lang: page.locale ?? ctx.defaultLanguage };
      const loadData = () => ctx.getPageData(page);

      return {
        env,
        loadData,
        loadContent: () => loadContentPage(page, env),
        loadMarkdown: async () => {
          const [pageData, text] = await Promise.all([loadData(), ctx.getPageText(page)]);
          return composeMarkdown({ ...env, pageData }, text);
        },
      };
    }

    const { entry, params } = found;
    const route = entry.route!;
    const env = { route, path: url, lang: route.lang };
    const dynamic = routes.getPageRender(url) === "dynamic";
    const own = dynamic ? request : undefined;
    const renderPage = () => loadRoutePage(entry, env, params, own, false);

    // A page the build generates reads its data alone, and one on demand renders to tell whether it is there.
    async function loadData() {
      if (!dynamic && routes.findListed(url)?.entry === entry) return ctx.getPageData(route, url);
      return (await renderPage())?.pageData;
    }

    // The Markdown of its form, or of its route's `markdown`, after the page tells it is there.
    const { form, markdown } = entry.info!;
    async function renderPageMarkdown() {
      const content = await renderPage();
      if (!content) return;

      let text: string;

      if (form) {
        const props = "props" in content ? content.props : {};
        const runtime = getRuntime(ctx);
        const scope = {
          page: { url, params, request: own },
          runtime,
          async readData(path: string) {
            const read = await runtime.routes.readData(path, own);
            return read.value;
          },
        };

        text = await renderPageForm(form, props, scope);
      } else {
        text = await markdown!({ params, lang: route.lang, request: own });
      }

      return composeMarkdown({ ...env, pageData: content.pageData }, text);
    }

    return {
      env,
      loadData,
      loadContent: () => loadRoutePage(entry, env, params, own, true),
      loadMarkdown: form || markdown ? renderPageMarkdown : undefined,
    };
  }

  /** An image of a page's data, which the content schemas validate, so this only tells an image from its texts. */
  function readOgImage(value: unknown): PageData["ogImage"] {
    if (typeof value !== "object" || value === null) return;
    if ("url" in value || "title" in value || "description" in value)
      return value as PageData["ogImage"];
  }

  return {
    fromLatestPlugin,
    getPageFile,
    async getPageData(target: Page | PageRoute, path?: string): Promise<PageData> {
      // Only a page route has `pages`.
      if ("pages" in target) {
        const entry = routes.findRouteEntry(target);
        if (!entry) {
          throw new VueshoError(
            `\`getPageData(route, path)\` receives a route at "${target.path}" that is not a page route of the site: pass one of \`getPageRoutes()\`.`,
          );
        }

        const url = normalizeUrlPath(path ?? target.path);
        const own = await entry.info!.data?.({
          params: matchRoute(target.path, url) ?? {},
          lang: target.lang,
        });

        return loadRouteData(target, url, own ?? {});
      }

      const page = target;
      const data = page.data as Record<string, unknown>;
      const { title, description, full, layout, ogImage, noindex, colorMode } = data;

      const [modified, file] = await Promise.all([
        ctx.getPageLastModified(page),
        ctx.getPageFile(page),
      ]);
      // A page shown in the fallback language has it too, since search engines index the page it shows instead.
      const unindexed = noindex === true || ctx.getFallbackOrigin(page) !== undefined;

      return transformPage(
        {
          // Without a `title`, the page is named by its last slug, as in Fumapress.
          title: toText(title) ?? page.slugs.at(-1),
          description: toText(description),
          full: full === true || undefined,
          layout: typeof layout === "string" ? layout : undefined,
          ogImage: readOgImage(ogImage),
          githubUrl: file === undefined ? undefined : ctx.getFileUrl(file),
          lastModified: modified?.toISOString(),
          noindex: unindexed ? true : undefined,
          colorMode:
            colorMode === "light" || colorMode === "dark" || colorMode === "system"
              ? colorMode
              : undefined,
        },
        { page, path: page.url, lang: page.locale ?? ctx.defaultLanguage },
      );
    },
    // The data of a page names the modules of its build, which the app of another build mustn't mix with its own.
    async getContent(path: string, request?: Request) {
      const content = await resolvePage(path, request)?.loadContent();
      return content && env.assets ? { ...content, build: env.assets.entry } : content;
    },
    async getPageEnv(path: string, request?: Request): Promise<HeadEnv | undefined> {
      const found = resolvePage(path, request);
      const pageData = await found?.loadData();

      return pageData && { ...found!.env, pageData };
    },
    getPageMarkdown: async (path: string, request?: Request) =>
      resolvePage(path, request)?.loadMarkdown?.(),
    /** The content of a page without its table of contents and the ids its render gives, which the render reads. */
    async loadContentWithoutOutputs(page: Page): Promise<PageContent> {
      const own: PageEnv = { page, path: page.url, lang: page.locale ?? ctx.defaultLanguage };
      const content = await loadContentPage(page, own, false);

      return env.assets ? { ...content, build: env.assets.entry } : content;
    },
    // A chunk the build kept private, for the page whose module loads it, or a 404.
    async servePrivateModule(key: string, file: string): Promise<Response> {
      const url = parsePrivateModuleKey(key);
      const page = url === undefined ? undefined : ctx.getPage(url);
      const body = page && (await ctx.getPageBody(page));
      if (!body || !("file" in body)) return respondNotFound();

      // Only a chunk that the page's module loads from its folder.
      const build = env.assets;
      const files = await build?.getModuleFiles(body.file);
      const loads = files?.private?.includes(file) || files?.lazy?.includes(file);
      const code = loads && build?.privateModules?.[file];
      if (!code) return respondNotFound();

      return new Response(await code(), {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          // Only some readers may see the content of the chunk, so no shared cache keeps it, while a browser does, since
          // its name has the hash of its code.
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    },
    hasPrivateModules: () => Object.keys(env.assets?.privateModules ?? {}).length > 0,
  };
}

export function pagesPlugin(): Plugin {
  // A tree serializes once, and the content a request reads has trees of its own.
  const trees = createCache<Promise<SerializedPageTree>>();

  return {
    name: "core:pages",
    routes({ createApi, createDataRoute }) {
      const { pages, externalLanguages } = getRuntime(this);

      // The path names the page, so middleware guards the chunk with the page.
      if (pages.hasPrivateModules()) {
        createApi({
          path: `${PRIVATE_MODULES}[page]/[file]`,
          // Only a page that renders on demand has private chunks.
          render: "dynamic",
          page: (params) => parsePrivateModuleKey(params.page),
          GET: (_request, { params }) => pages.servePrivateModule(params.page, params.file),
        });
      }

      for (const lang of this.languages) {
        createDataRoute({
          path: toSiteDataPath(lang),
          render: this.getContentRender(),
          shared: true,
          load: async (): Promise<SiteData> => {
            const { name, description, dir } = this.getSite(lang);
            const tree = this.getPageTree(lang);
            const [allRootProps, layoutProps] = await Promise.all([
              this.getRootProps({ lang }),
              this.getLayoutProps({ lang }),
            ]);

            const { colorMode, ...rootProps } = allRootProps;

            return {
              layoutProps: await serializeLayoutProps(layoutProps),
              rootProps,
              site: { name, description },
              tree: await trees([tree], () => serializePageTree(tree)),
              i18n: createSiteI18n(this, lang, externalLanguages),
              colorMode,
              dir,
              notFound: toNotFoundPath(this, lang),
            };
          },
        });
      }

      // One route serves the page data of every language, and follows its page, so the build generates the data of the
      // pages it generates.
      createDataRoute({
        path: PAGE_DATA_ROUTE,
        staticParams: () => {
          const urls = new Set<string>();
          for (const page of this.getPages()) urls.add(page.url);
          for (const route of this.getPageRoutes()) {
            for (const page of route.pages) urls.add(page.path);
          }

          return Array.from(urls, (url) => ({ path: toPageDataParam(url) }));
        },
        page: (params) => parsePageDataParam(params.path),
        load: ({ params, request }) => {
          const url = parsePageDataParam(params.path);
          return url === undefined ? undefined : this.getContent(url, request);
        },
      });
    },
  };
}
