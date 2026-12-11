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
import { encodePath, normalizeUrlPath } from "../routes/paths";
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

  function getPageFile(page: Page): string | undefined {
    const ref = (page.data as { [moduleKey]?: ModuleRef })[moduleKey];
    if (ref || page.absolutePath === undefined) return ref?.file.split("?")[0];

    return relative(process.cwd(), page.absolutePath).split(sep).join("/");
  }

  const byFiles = createCache<Map<string, Page[]>>();

  async function transformPage(data: PageData, env: PageEnv): Promise<PageData> {
    const defined: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) if (value !== undefined) defined[key] = value;

    let out: PageData = Object.freeze(defined);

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

  async function collectHead(
    page: PageEnv,
    pageData: PageData,
  ): Promise<Pick<PageContent, "head">> {
    const at = { ...page, pageData };
    const [own, ...ofPlugins] = await Promise.all([
      typeof ofSite === "function" ? ofSite.call(ctx, at) : ofSite,
      ...plugins.map((plugin) => plugin.head?.call(ctx, at)),
    ]);

    const tags = mergeHead(
      env.head ?? [],
      ...[...ofPlugins, own].map((list) => addBaseToTags(list, ctx.base)),
    );

    return tags.length > 0 ? { head: tags } : {};
  }

  async function resolveBodyContent(
    page: Page,
    owner: string,
    outputs = true,
  ): Promise<PageBodyContent> {
    const body = await ctx.getPageBody(page);
    const mod = body && "load" in body ? await body.load() : undefined;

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

      for (const { file, suffix } of mod.links) {
        let found: Page | undefined;

        for (const other of pagesOfFiles.get(file) ?? []) {
          if (other.locale !== page.locale) continue;
          const params = Object.entries(other.params ?? {});
          if (!params.every(([name, value]) => page.params?.[name] === value)) continue;

          found ??= other;
          if (other.type === page.type) {
            found = other;
            break;
          }
        }

        if (found) links[file + suffix] = encodePath(found.url) + suffix;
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
      ...(outputs && (await collectHead(env, pageData))),
    };
  }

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

    const [own, view, props, contentOf] = await Promise.all([
      info.data ? info.data(at) : {},
      info.view?.(at),
      info.props ? info.props(at) : {},
      whole ? info.contentOf?.(at) : undefined,
    ]);

    if (own === undefined || (info.kind === "view" && !view) || props === undefined) {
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

    async function loadData() {
      if (!dynamic && routes.findListed(url)?.entry === entry) return ctx.getPageData(route, url);
      return (await renderPage())?.pageData;
    }

    const { loadForm, markdown } = entry.info!;
    async function renderPageMarkdown() {
      const content = await renderPage();
      if (!content) return;

      let text: string;

      if (loadForm) {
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

        text = await renderPageForm(await loadForm(), entry.owner, props, scope);
      } else {
        text = await markdown!({ params, lang: route.lang, request: own });
      }

      return composeMarkdown({ ...env, pageData: content.pageData }, text);
    }

    return {
      env,
      loadData,
      loadContent: () => loadRoutePage(entry, env, params, own, true),
      loadMarkdown: loadForm || markdown ? renderPageMarkdown : undefined,
    };
  }

  return {
    fromLatestPlugin,
    getPageFile,
    async getPageData(target: Page | PageRoute, path?: string): Promise<PageData> {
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
      const { title, description, full, layout, noindex, colorMode } = data;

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
    async loadContentWithoutOutputs(page: Page): Promise<PageContent> {
      const own: PageEnv = { page, path: page.url, lang: page.locale ?? ctx.defaultLanguage };
      const content = await loadContentPage(page, own, false);

      return env.assets ? { ...content, build: env.assets.entry } : content;
    },
    async servePrivateModule(key: string, file: string): Promise<Response> {
      const url = parsePrivateModuleKey(key);
      const page = url === undefined ? undefined : ctx.getPage(url);
      const body = page && (await ctx.getPageBody(page));
      if (!body || !("file" in body)) return respondNotFound();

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
  const trees = createCache<Promise<SerializedPageTree>>();

  return {
    name: "core:pages",
    routes({ createApi, createDataRoute }) {
      const { pages, externalLanguages } = getRuntime(this);

      // The path names the page, so middleware guards the chunk with the page.
      if (pages.hasPrivateModules()) {
        createApi({
          path: `${PRIVATE_MODULES}[page]/[file]`,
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
