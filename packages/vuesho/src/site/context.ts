import type { PageRenderEnv, RenderOutput } from "../server/render";
import type { ClientBuild } from "../assets/client-build";
import { createContent, getRequestContext, type Content, type LoaderInput } from "./content";
import { findPath } from "../content/page-tree";
import {
  collectFrontmatterFields,
  formatIssues,
  validateFrontmatter,
  type StandardSchemaV1,
} from "../content/schema";
import {
  resolveLanguages,
  mergeTranslations,
  type ExternalLanguage,
  type SiteOfLanguage,
  type Texts,
} from "../i18n/i18n";
import type { I18nConfig } from "../i18n/index";
import { parseLocale, localizePath, toPageUrl } from "../i18n/locale";
import { checkThemeNames } from "../highlight/highlighter";
import type { MarkdownOptions } from "../markdown/compile";
import { toJson } from "../pages/serialize";
import { createPages, type Pages } from "../pages/pages";
import { normalizeUrlPath, toSiteUrl, classifyUrl, joinBase, splitPath } from "../routes/paths";
import { createRoutes, type CustomPageInput, type RouteRules, type Routes } from "../routes/routes";
import { resolveColorMode, type ColorModeOptions } from "./color-mode";
import { loadComponent } from "./lazy-component";
import { VueshoError } from "./error";
import { toFileUrl, type HeadTag } from "./head";
import { mergeLayers } from "./merge";
import {
  flatten,
  toBuiltPlugin,
  type AnyPlugin,
  type AppShape,
  type BuiltPlugin,
  type HeadEnv,
  type LangEnv,
  type LayoutProps,
  type PageRoute,
  type RenderMode,
  type RootProps,
} from "./plugin";
import type { Site, SiteContext } from "./site";
import type {
  LoaderOptions,
  LoaderOutput,
  PageBody,
  PageContent,
  PageData,
  PageTree,
  PageTreeTransformer,
  SiteConfig,
  Source,
  StructuredData,
  TOCEntry,
} from "./types";

/** The site at runtime: `this` in hooks and options, and the result of `getSiteContext()`. */
// Its functions that take a page are methods, so the context of one site fits the context of any site.
export interface Context<out C extends AppShape = AppShape> {
  /** The `site` option of `.config()`. `getSite()` gives it for a language. */
  readonly site: SiteConfig;
  /**
   * Aborted when another start of the site replaces this one, like after an edit of the config in development, when the
   * dev server stops, and when a build has generated its files.
   */
  readonly signal: AbortSignal;
  /** The config's `markdown`, which the server compiles Markdown with. */
  readonly markdown?: MarkdownOptions;
  /** Each language's texts, by key. */
  readonly translations: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The base path, with a trailing slash. */
  readonly base: string;
  /** The Nitro preset the site runs with, like `vercel`. */
  readonly nitroPreset?: string;
  /** The `i18n` option of `createSite()`, when the site sets it. */
  readonly i18n?: I18nConfig<C["lang"]>;
  /** The site's languages, or the one from `site.lang` without `i18n`. */
  readonly languages: readonly C["lang"][];
  /** The language of a path without one. */
  readonly defaultLanguage: C["lang"];
  /**
   * The content sources by key, each the object that `createSite()` was given, so a plugin finds the sources of its kind
   * by their own fields, also a source without a page. A site of one source has it at the key `undefined`.
   */
  getSources(): ReadonlyMap<C["source"], Source>;
  /** The content pages, in every language or in one, as the content was when the request started. */
  getPages(lang?: C["lang"]): C["page"][];
  /** A content page by its URL without the base path, with `props` for its content and outputs. */
  getPage(
    path: string,
    options?: { props?: Record<string, unknown> },
  ): (C["page"] & { readonly props?: Record<string, unknown> }) | undefined;
  /** The Fumadocs content loader, whose pages are those of `getPages()`. */
  getLoader(): LoaderOutput<{
    page: C["page"];
    meta: C["meta"];
    i18n: I18nConfig<C["lang"]> | undefined;
  }>;
  /** A language's page tree, which is a new object only when the content changed. @defaultValue the default language */
  getPageTree(lang?: C["lang"]): PageTree.Root;
  /** The result of the latest plugin whose `getPageBody` gives one, like each `getPage*` content hook below. */
  getPageBody(page: C["page"]): Promise<PageBody | undefined>;
  /** A content page's table of contents. */
  getPageToc(page: C["page"]): Promise<TOCEntry[] | undefined>;
  /** A content page's Markdown. */
  getPageText(page: C["page"]): Promise<string | undefined>;
  /** A content page's search data: its headings and the text under them. */
  getPageStructuredData(page: C["page"]): Promise<StructuredData | undefined>;
  /** When a content page last changed. */
  getPageLastModified(page: C["page"]): Promise<Date | undefined>;
  /** When a content page was written. */
  getPageCreatedAt(page: C["page"]): Promise<Date | undefined>;
  /** A content page's source file, relative to the project root. */
  getPageFile(page: C["page"]): Promise<string | undefined>;
  /** The page data the browser receives for a page, after the `transformPage` hooks. */
  getPageData(page: C["page"]): Promise<PageData>;
  getPageData(route: PageRoute<C>, path: string): Promise<PageData>;
  /** The custom pages, views and not found pages, one route per language. Throws in `routes`. */
  getPageRoutes(): readonly PageRoute<C>[];
  /** What the browser receives for a URL, or none for a 404. */
  getContent(path: string, request?: Request): Promise<PageContent | undefined>;
  /** The page at a URL as hooks receive it, its content page or its route with its page data, or none for a 404. */
  getPageEnv(path: string, request?: Request): Promise<HeadEnv<C> | undefined>;
  /** The page at a URL as Markdown: its title, its description, then its text. */
  getPageMarkdown(path: string, request?: Request): Promise<string | undefined>;
  /** The language of a site path. */
  getLanguage(path: string): C["lang"];
  /** A path in a language, with its prefix unless `hideLocale` hides it. */
  localizePath(lang: C["lang"], path: string): string;
  /** A language's home: its root when a page is there, or else the first page in its page tree. */
  getHomeUrl(lang: C["lang"]): string;
  /**
   * The page in every language it has a file in, itself included, or none without a translation. For a route, it's the
   * route's page at `path`, with the translations the route lists.
   */
  getPageAlternates(page: C["page"]): { lang: C["lang"]; url: string }[];
  getPageAlternates(route: PageRoute<C>, path: string): { lang: C["lang"]; url: string }[];
  /** The fallback language's page that a page without its own file shows. */
  getFallbackOrigin(page: C["page"]): C["page"] | undefined;
  /** How the page at a path renders, or none when the path has no page. */
  getPageRender(path: string): RenderMode | undefined;
  /** How a route renders when it reads the content of every source, or of the given ones. */
  getContentRender(source?: C["source"] | readonly C["source"][]): RenderMode;
  /** The `Cache-Control` for a response rendered on request from a page. */
  getCacheControl(page: C["page"]): string | undefined;
  /** Reads the dynamic sources again now, in this server instance. */
  revalidateLoader(source?: C["source"]): Promise<void>;
  /** Marks the dynamic sources stale, so the next request reads them again. */
  invalidateLoader(source?: C["source"]): void;
  /** Adds the base path to a site path and encodes it, like `addBasePath()` from `vuesho/client`. */
  addBasePath(path: string): string;
  /** A path's full URL from `site.baseUrl`, or else the path with the base path. */
  absoluteUrl(path: string): string;
  /** A file's URL on the `site.git` host, with `file` from the project root. */
  getFileUrl(file: string): string | undefined;
  /** The site in a language, with what `site.languages` sets for it. */
  getSite(lang: C["lang"]): SiteOfLanguage & { label: string };
  /** The props every layout shares in a language. */
  getLayoutProps(env: LangEnv<C>): Promise<LayoutProps>;
  /** The root component's props in a language, with `ui.colorMode` over the plugins' color mode. */
  getRootProps(env: LangEnv<C>): Promise<RootProps & { colorMode: Required<ColorModeOptions> }>;
  /** A page's data from its frontmatter: the output of `schema`, with the plugins' frontmatter fields. */
  validateFrontmatter<Output extends object>(
    schema: StandardSchemaV1<unknown, Output>,
    frontmatter: Record<string, unknown>,
  ): Promise<Output & Record<string, unknown>>;
  /** Renders the component that the theme's `bodies` names `type` alone to HTML, with `props` as JSON. */
  getBodyHtml(body: { type: string; props: object }): Promise<string>;
}

export interface SiteEnv {
  base?: string;
  trailingSlash?: boolean;
  pages?: readonly CustomPageInput[];
  routeRules?: RouteRules;
  static?: boolean;
  nitroPreset?: string;
  head?: readonly HeadTag[];
  bodies?: Readonly<Record<string, unknown>>;
  reload?: () => void;
  components?: () => Promise<Readonly<Record<string, unknown>>>;
  render?: (env: PageRenderEnv) => Promise<RenderOutput>;
  assets?: Pick<ClientBuild, "entry" | "app" | "getModuleFiles" | "privateModules">;
  builtIn?: readonly AnyPlugin[];
  builtPlugins?: readonly BuiltPlugin[];
}

export interface Runtime {
  ctx: Context;
  plugins: readonly AnyPlugin[];
  ownPlugins: readonly AnyPlugin[];
  trailingSlash: boolean;
  content: Content;
  routes: Routes;
  pages: Pages;
  components: () => Promise<Readonly<Record<string, unknown>>>;
  env: SiteEnv;
  controller: AbortController;
  run: Content["run"];
  externalLanguages: readonly ExternalLanguage[];
}

const runtimes = new WeakMap<Context, Runtime>();

export const getRuntime = (ctx: Context): Runtime => runtimes.get(ctx)!;

async function createRuntime(app: Site<any, any>, env: SiteEnv): Promise<Runtime> {
  const { content: input, options, plugins: listed, config } = app["~site"];
  const site: SiteConfig = config.site ?? {};
  if (site.baseUrl !== undefined && !URL.canParse(site.baseUrl)) {
    throw new VueshoError(
      `\`site.baseUrl\` is "${site.baseUrl}", which is not a URL: write it with its protocol, like "https://docs.example.com".`,
    );
  }

  if (config.markdown?.highlight) checkThemeNames(config.markdown.highlight);

  if (site.git?.url !== undefined && !URL.canParse(site.git.url)) {
    throw new VueshoError(
      `\`site.git.url\` is "${site.git.url}", which is not a URL: write the instance of the host with its protocol, like "https://git.example.com".`,
    );
  }

  const base = `/${(env.base ?? "/").replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");
  const trailingSlash = env.trailingSlash === true;
  const ui = config.ui ?? {};
  const plugins: AnyPlugin[] = [];
  const { i18n, languages, defaultLanguage, externalLanguages, findSite } = resolveLanguages(
    site,
    options.i18n,
  );
  const translations: Record<string, Readonly<Record<string, string>>> = {};
  const content = createContent(
    input,
    { i18n, languages, isStatic: env.static === true },
    () => ctx,
  );

  const sources: ReadonlyMap<string | undefined, Source> = new Map(content.sources);
  const own = flatten(listed, { getSources: () => sources });

  if (env.builtPlugins) {
    const quote = (keys: readonly string[]) => keys.map((key) => `"${key}"`).join(", ");
    const describe = (built: readonly BuiltPlugin[]) => {
      const names = built.map(({ plugin, module, pageData = [], frontmatter = [] }) => {
        const parts = [
          ...(module ? [`theme "${module}"`] : []),
          ...(pageData.length > 0 ? [`page data ${quote(pageData)}`] : []),
          ...(frontmatter.length > 0 ? [`frontmatter ${quote(frontmatter)}`] : []),
        ];
        return parts.length > 0 ? `"${plugin}" (${parts.join("; ")})` : `"${plugin}"`;
      });
      return names.join(", ") || "none";
    };

    const ofServer = describe(own.map(toBuiltPlugin));

    if (ofServer !== describe(env.builtPlugins)) {
      throw new VueshoError(
        `The server has the plugins ${ofServer}, and the app was built with ${describe(env.builtPlugins)}: the build reads the plugins of \`vuesho.config\`, like their themes, so create the plugins from values the build has too, and build again.`,
      );
    }
  }

  const controller = new AbortController();
  const stripPagePrefix = (path: string) => {
    if (i18n?.hideLocale !== "always" || classifyUrl(path) !== "site") return path;

    const [pathname, rest] = splitPath(path);

    return routes.resolve(normalizeUrlPath(pathname)) ? toPageUrl(i18n, pathname) + rest : path;
  };

  let sourcesBeingRead = 0;
  let reloadPending = false;
  const requestReload = (changed: boolean) => {
    if (!env.reload) return;
    reloadPending ||= changed;

    queueMicrotask(() => {
      if (!reloadPending || sourcesBeingRead > 0) return;

      reloadPending = false;
      env.reload?.();
    });
  };

  const ctx: Context = {
    site,
    signal: controller.signal,
    markdown: config.markdown,
    translations,
    base,
    nitroPreset: env.nitroPreset,
    i18n,
    languages,
    defaultLanguage,
    getSources: () => sources,
    getPages: (lang) =>
      content
        .getLoader()
        .getPages(i18n ? lang : undefined)
        .filter((page) => !routes.findListed(page.url)),
    getPage(path, options) {
      const page = content.getLoader().getPageByUrl(normalizeUrlPath(path));
      if (!page || routes.findListed(page.url)) return;
      if (!options?.props) return page;

      const { props } = options;
      const withProps = content.getLoader().getPage(page.slugs, { language: page.locale, props });
      return { ...(withProps ?? page), props };
    },
    getLoader: () => content.getLoader() as never,
    getPageTree: (lang = defaultLanguage) =>
      content.getLoader().getPageTree(i18n ? lang : undefined),
    getPageBody: (page) => pages.fromLatestPlugin("getPageBody", page),
    getPageToc: (page) => pages.fromLatestPlugin("getPageToc", page),
    getPageText: (page) => pages.fromLatestPlugin("getPageText", page),
    getPageStructuredData: (page) => pages.fromLatestPlugin("getPageStructuredData", page),
    getPageLastModified: (page) => pages.fromLatestPlugin("getPageLastModified", page),
    getPageCreatedAt: (page) => pages.fromLatestPlugin("getPageCreatedAt", page),
    getPageFile: async (page) => pages.getPageFile(page),
    getPageData: (target: AppShape["page"] | PageRoute, path?: string) =>
      pages.getPageData(target, path),
    getPageRoutes: () => routes.list(),
    getContent: (path, request) => pages.getContent(path, request),
    getPageEnv: (path, request) => pages.getPageEnv(path, request),
    getPageMarkdown: (path, request) => pages.getPageMarkdown(path, request),
    getLanguage: (path) =>
      (i18n && parseLocale(i18n, normalizeUrlPath(path)).lang) ?? defaultLanguage,
    localizePath: (lang, path) => localizePath(i18n, lang, path),
    getHomeUrl(lang) {
      const home = ctx.localizePath(lang, "/");
      if (ctx.getPageRender(home)) return home;

      const found = findPath(
        ctx.getPageTree(lang).children,
        (node) => node.type === "page" && !node.external && !!ctx.getPage(node.url),
        { includeSeparator: false },
      );

      return (found?.at(-1) as PageTree.Item | undefined)?.url ?? home;
    },
    getPageAlternates(target: AppShape["page"] | PageRoute, path?: string) {
      if (!i18n) return [];

      const out: { lang: string; url: string }[] = [];

      if ("pages" in target) {
        const listed = routes.findListed(path!);
        const translations = listed?.entry.route === target ? listed.page.translations : [];
        for (const { lang, path: url } of translations) out.push({ lang, url });
      } else {
        for (const lang of languages) {
          const other = content.getLoader().getPage(target.slugs, lang);
          if (other && !ctx.getFallbackOrigin(other)) out.push({ lang, url: other.url });
        }
      }

      return out.length > 1 ? out : [];
    },
    // The loader shares the data of a file between the languages that show it, so a page without a translation is told
    // by its data, as `fallbackOrigin()` of Fumapress does.
    getFallbackOrigin(page) {
      if (!i18n) return;

      const lang = i18n.fallbackLanguage ?? i18n.defaultLanguage;
      if (page.locale === lang) return;

      const origin = content.getLoader().getPage(page.slugs, lang);
      return origin?.path === page.path && origin.data === page.data ? origin : undefined;
    },
    getPageRender: (path) => routes.getPageRender(path),
    getContentRender: (source) => routes.getContentRender(source),
    getCacheControl: (page) => content.getCacheControl(page),
    async revalidateLoader(source) {
      sourcesBeingRead++;
      let read = false;

      try {
        await content.revalidate(source);
        read = true;
      } finally {
        sourcesBeingRead--;
        requestReload(read);
      }
    },
    invalidateLoader(source) {
      content.invalidate(source);
      requestReload(true);
    },
    addBasePath: (path) => joinBase(base, stripPagePrefix(path), trailingSlash),
    absoluteUrl(path) {
      // Encoded, so `new URL()` never reads the path as the start of another URL.
      const url = toSiteUrl(base, normalizeUrlPath(stripPagePrefix(path)), trailingSlash);

      return site.baseUrl ? new URL(url, site.baseUrl).href : url;
    },
    getFileUrl: (file) => (site.git ? toFileUrl(site.git, file) : undefined),
    getSite(lang) {
      const own = findSite(lang);

      return { ...own, label: own.label ?? translations[lang]?.displayName ?? lang };
    },
    async validateFrontmatter(schema, frontmatter) {
      const result = await validateFrontmatter(
        fields,
        frontmatter,
        schema,
        "the schema of the source",
      );
      if ("value" in result) return result.value as never;

      throw new VueshoError(`The frontmatter doesn't match:${formatIssues(result.issues)}`);
    },
    async getLayoutProps(env) {
      const { layoutProps } = ui;
      const [ofSite, ...ofPlugins] = await Promise.all([
        typeof layoutProps === "function" ? layoutProps.call(ctx, env) : layoutProps,
        ...plugins.map((plugin) => plugin.layoutProps?.call(ctx, env)),
      ]);

      const merged = mergeLayers<LayoutProps>([...ofPlugins, ofSite], { joinLists: true });
      const links = [ofSite, ...ofPlugins].flatMap((props) => props?.links ?? []);

      return links.length > 0 ? { ...merged, links } : merged;
    },
    async getRootProps(env) {
      const layers = await Promise.all(plugins.map((plugin) => plugin.rootProps?.call(ctx, env)));
      const merged: RootProps = mergeLayers(layers);
      const image = layers.findLast((layer) => layer?.image)?.image;
      const colorMode = mergeLayers<object>([merged.colorMode, ui.colorMode]) as ColorModeOptions;

      return { ...merged, image, colorMode: resolveColorMode(colorMode) };
    },
    async getBodyHtml({ type, props }) {
      const bodies = env.bodies ?? {};
      if (!Object.hasOwn(bodies, type)) {
        throw new VueshoError(
          `The body "${type}" has no component in \`bodies\` of the theme: list the plugin whose theme gives it, or give a component in \`bodies\` of the theme of the site.`,
        );
      }

      const [component, json, server] = await Promise.all([
        loadComponent(bodies[type] as object),
        toJson(props, `The body "${type}"`, "props"),
        import("../server/render"),
      ]);

      return server.renderComponent(component, json);
    },
  };

  const routes = createRoutes(ctx, {
    plugins,
    content,
    customPages: env.pages,
    isStatic: env.static === true,
    routeRules: env.routeRules,
  });

  const pages = createPages({ ctx, plugins, routes, head: config.head, env });
  const runtime: Runtime = {
    ctx,
    plugins,
    ownPlugins: own,
    trailingSlash,
    content,
    routes,
    pages,
    components: env.components ?? (async () => ({})),
    env,
    controller,
    run(options, handle) {
      current = ctx;

      return content.run(options, handle);
    },
    externalLanguages,
  };

  runtimes.set(ctx, runtime);

  plugins.push(...(env.builtIn ?? []), ...own);

  const texts = ui.translations as Record<string, unknown> | undefined;

  Object.assign(
    translations,
    await mergeTranslations(
      languages.map((lang) => ({ lang, tag: findSite(lang).lang })),
      plugins,
      (lang) => (i18n ? texts?.[lang] : texts) as Texts<string> | undefined,
    ),
  );

  const fields = collectFrontmatterFields(plugins);

  for (const plugin of plugins) await plugin.init?.call(ctx);

  const { i18n: _i18n, ...siteOptions } = options;
  const ofSite = siteOptions as Partial<LoaderOptions>;
  let mergedOptions: Readonly<Partial<LoaderOptions>> = Object.freeze({ ...ofSite });
  for (const plugin of plugins) {
    const changed = await plugin.configureLoader?.call(ctx, mergedOptions);
    if (changed) mergedOptions = Object.freeze({ ...mergedOptions, ...changed, ...ofSite });
  }

  const byTree = new WeakMap<object, object>();
  const withTexts = (transformer: PageTreeTransformer<any>): PageTreeTransformer<any> => {
    const out: Record<string, unknown> = {};

    const entries = Object.entries(transformer) as [
      string,
      ((...args: never[]) => unknown) | undefined,
    ][];

    for (const [kind, transform] of entries) {
      if (!transform) {
        out[kind] = transform;
        continue;
      }

      out[kind] = function (this: { locale?: string }, ...args: unknown[]) {
        let own = byTree.get(this);

        if (!own) {
          const texts = ctx.translations[this.locale ?? ctx.defaultLanguage];
          own = Object.create(this, { texts: { value: texts, enumerable: true } }) as object;
          byTree.set(this, own);
        }

        return Reflect.apply(transform, own, args);
      };
    }

    return out as PageTreeTransformer<any>;
  };
  const loaderPlugins: LoaderInput["plugins"] = [];

  for (const { name, transformStorage, transformPageTree } of plugins) {
    if (!transformStorage && !transformPageTree) continue;

    loaderPlugins.push({
      name,
      transformStorage,
      transformPageTree: transformPageTree && withTexts(transformPageTree),
    });
  }

  const { pageTree } = mergedOptions;

  const loaderOptions: LoaderInput = {
    ...mergedOptions,
    ...(pageTree?.transformers && {
      pageTree: { ...pageTree, transformers: pageTree.transformers.map(withTexts) },
    }),
    plugins: loaderPlugins,
  };

  await content.start(loaderOptions, fields);
  for (const plugin of plugins) await plugin.configure?.call(ctx);
  await routes.create();

  return runtime;
}

let current: Context | undefined;

export interface Start {
  (): Promise<Runtime>;
  abort(): void;
}

export function createStart(app: Site<any, any>, env: SiteEnv): Start {
  let started: Promise<Runtime> | undefined;

  const start = async () => {
    if (!started) {
      const own = createRuntime(app, env);
      const forget = () => {
        if (started === own) started = undefined;
      };

      own.then(({ ctx }) => ctx.signal.addEventListener("abort", forget), forget);
      started = own;
    }

    const runtime = await started;
    current = runtime.ctx;

    return runtime;
  };

  const abort = () => {
    started?.then(
      (runtime) => runtime.controller.abort(),
      () => {},
    );
  };

  return Object.assign(start, { abort });
}

export const getRunningContext = (): Context | undefined => getRequestContext() ?? current;

/** The context of the running site, for server code outside of hooks: `getSiteContext<typeof app>()`. */
export function getSiteContext<A extends Site<any, any> = Site>(): SiteContext<A> {
  const out = getRunningContext();
  if (!out) throw new VueshoError("`getSiteContext()` is read before the site started.");
  return out as SiteContext<A>;
}
