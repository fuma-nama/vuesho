import type { Site } from "../../vuesho/src/site/site";
import { createStart, type Context } from "../../vuesho/src/site/context";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../vuesho/src/pages/app-data";
import type { PageContent } from "../../vuesho/src/site/types";
import type { ClientBuild, ModuleFiles } from "../../vuesho/src/assets/client-build";
import { createFetchHandler as createHandler } from "../../vuesho/src/server/index";
import { toSiteEnv, type ServerOptions } from "../../vuesho/src/server/handler";
import {
  buildSite,
  type BuildOptions,
  type BuildResult,
  type PublicOutput,
} from "../../vuesho/src/server/build";
import { flatten, toBuiltPlugin } from "../../vuesho/src/site/plugin";
import { listSources } from "../../vuesho/src/site/content";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { renderPage, type PageRenderEnv } from "../../vuesho/src/server/render";
import type { Theme } from "vuesho/client";
import type { RouteRecord } from "../../vuesho/src/app/app";
import type { PluginThemeEntry } from "../../vuesho/src/app/theme";

/**
 * `createFetchHandler()` with the options that the server entry of a built site gives too, like `assets`, which its
 * public signature leaves out.
 */
export const createFetchHandler: (
  options: ServerOptions,
) => (request: Request) => Promise<Response> = createHandler;

/**
 * What the build gives the app of the site. It is here rather than beside `createTestApp()`, since the programs of the
 * packages that serve a site type-check this module without Vue's compiler, and that module imports the theme's `.vue`
 * files.
 */
export interface TestSite {
  theme: Theme;
  plugins?: readonly PluginThemeEntry[];
  routes?: readonly RouteRecord[];
}

/**
 * A public output in memory. `files` holds what the output has before the build, like the files of `public/` and of
 * the client build, by their path from its root.
 */
export function createMemoryOutput(files = new Map<string, string | Uint8Array>()): PublicOutput {
  return {
    async write(file, content) {
      files.set(file, content);
    },
    read(file) {
      const content = files.get(file);
      if (content === undefined) throw new Error(`No file "${file}"`);

      return typeof content === "string"
        ? new TextEncoder().encode(content)
        : new Uint8Array(content);
    },
    async remove(file) {
      files.delete(file);
    },
    list: async () => [...files.keys()],
  };
}

/**
 * A fake browser build. The app loads the script `entry` and the given stylesheets and modules, and every other module
 * is one file of `assets/` that loads nothing else.
 */
export const createClientBuild = ({
  entry = "",
  css = [],
  js = [],
}: { entry?: string } & Partial<Pick<ModuleFiles, "css" | "js">> = {}): ClientBuild => ({
  entry,
  app: "app.ts",
  getModuleFiles: async (module) =>
    module === "app.ts"
      ? { url: "/app.js", css, js }
      : { url: `/assets/${module}.js`, css: [], js: [] },
});

export type Get = (path: string, init?: RequestInit) => Promise<Response>;

/** The props of the search dialog in a language, as the site data gives them to the root component. */
export async function getSearchDialogProps(
  get: Served,
  lang: string,
): Promise<Record<string, unknown>> {
  return (await get.siteData(lang)).rootProps.search?.options ?? {};
}

type BuiltPlugins = NonNullable<ServerOptions["builtPlugins"]>;

export interface ServeOptions extends Partial<Omit<ServerOptions, "site" | "render" | "start">> {
  /** The theme of the app. Without `plugins`, the app was built with the plugins of the site. */
  theme?: Pick<ServerOptions, "head" | "bodies"> & { plugins?: BuiltPlugins };
  /**
   * The app of the site, which renders the pages as on a site, with what a router hook sends elsewhere redirected.
   * Without it, `html` gives the HTML of a page from its content and what the server gives the render.
   */
  app?: TestSite;
  html?: (content: PageContent | undefined, env: PageRenderEnv) => string;
  /** The files the output has before the build, like those of `public/` and of the client build. */
  output?: Record<string, string>;
}

export interface Built extends BuildResult {
  /** The files of the output, by their path from its root with a leading `/`. */
  files: Map<string, string | Uint8Array>;
}

export interface Served extends Get {
  /** Serves the files that a build of the same site writes, as a static host would. */
  prerenderer: Get;
  build: (options?: BuildOptions) => Promise<Built>;
  /** The context of the site, which the first request starts, as the hooks of plugins receive it. */
  context: () => Promise<Context>;
  /**
   * What the browser receives for a path without the base path, as a JSON value, or `undefined` for a 404. It requests
   * the page with `init`, like the cookie of an audience, and gives the content its render read.
   */
  content: (path: string, init?: RequestInit) => Promise<PageContent | undefined>;
  /** What the browser receives with every page of a language: its page tree, layout props and other site data. */
  siteData: (lang?: string) => Promise<SiteData>;
  /** The results of the built-in search of the site for a query, as the search dialog receives them. */
  search: (query: string, lang?: string) => Promise<unknown[]>;
}

/**
 * Starts the server of a site, for the tests of `vuesho` and of the packages built on it. Its `prerenderer` serves the
 * files that a build of the same site writes, and both read the same start of the site. The pages render with the app
 * of `options.app`, or else with a fake app that, like the real one, reads the site data, then the content of its page,
 * or of the not found page of its language.
 */
export function serve(app: Site, options: ServeOptions = {}): Served {
  const {
    html = (content) => `<h1>${content?.pageData.title}</h1>`,
    output = {},
    app: testApp,
    theme,
    ...rest
  } = options;
  const base = rest.base ?? "/";

  let started: Context | undefined;
  // The content each path rendered with, by its path in the site.
  const rendered = new Map<string, PageContent | undefined>();
  const handlerOptions: ServerOptions = {
    assets: createClientBuild({ entry: "/assets/entry.js" }),
    ...rest,
    ...(theme && { head: theme.head, bodies: theme.bodies }),
    site: app,
    async render(env) {
      started = env.ctx;
      const { ctx, path, lang, fallback } = env;
      // The not found page and the page of an error show the data of the not found page.
      const notFound = fallback !== undefined;
      const page = toPageDataPath(notFound ? ctx.localizePath(lang, "/404") : path);
      // Records the content the render read for its page.
      const record = async (route: string) => {
        const value = await env.load(route);
        if (route === page) rendered.set(path, notFound ? undefined : (value as PageContent));
        return value;
      };
      const { peek, forget, canAnswer } = env.load;
      const load = Object.assign(record, { peek, forget, canAnswer }) as PageRenderEnv["load"];

      if (testApp) {
        // The app imports the UI, which only the tests that render it load.
        const [{ createApp }, { resolveTheme }] = await Promise.all([
          import("../../vuesho/src/app/app"),
          import("../../vuesho/src/app/theme"),
        ]);
        // The theme of the test is typed by `vuesho/client`, the built package, as in `toAppSite()` of `./app`.
        const theme = resolveTheme(testApp.theme as never, testApp.plugins);
        const site = { theme, routes: testApp.routes ?? [] };
        return renderPage((...args) => createApp(site, ...args), { ...env, load });
      }

      await load(toSiteDataPath(lang));
      // The outputs of a page of Markdown render alone, without the fake app.
      if (env.root) return { html: await renderToString(createSSRApp(env.root)) };
      return { html: html(await load<PageContent>(page), env) };
    },
  };

  // The requests and the build read one start of the site, with the plugins the app was built with, once they are known.
  const env = toSiteEnv(handlerOptions);
  const ready = (async () => {
    if (theme) env.builtPlugins = theme.plugins ?? (await listBuiltPlugins(app));
  })();
  const start = createStart(app, env);
  const served = { ...handlerOptions, start };

  const handler = createHandler(served);
  const get: Get = async (path, init) => {
    await ready;
    return handler(new Request(`http://localhost${path}`, init));
  };

  const run = async (buildOptions?: BuildOptions): Promise<Built> => {
    await ready;
    const out = new Map<string, string | Uint8Array>(Object.entries(output));
    const result = await buildSite(served, createMemoryOutput(out), buildOptions);
    return { ...result, files: new Map([...out].map(([file, content]) => [`/${file}`, content])) };
  };

  // The prerenderer and the tests read one build with the default options.
  let built: Promise<Built> | undefined;
  const build = (buildOptions?: BuildOptions) =>
    buildOptions ? run(buildOptions) : (built ??= run());

  const prerenderer: Get = async (path) => {
    const { files } = await build();
    const content = files.get(path) ?? files.get(`${path.replace(/\/$/, "")}/index.html`);
    if (content === undefined) return new Response("Not Found", { status: 404 });

    const type = /\.html$|\/$|^[^.]*$/.test(path) ? "text/html; charset=utf-8" : "";
    return new Response(content as BodyInit, { headers: type ? { "Content-Type": type } : {} });
  };

  const toBasePath = (path: string) => `${base.slice(0, -1)}${path}`;

  async function context() {
    if (!started) {
      // A site with languages redirects its root to a language.
      const location = (await get(base)).headers.get("location");
      if (location) await get(new URL(location, "http://localhost").pathname);
    }
    if (!started) throw new Error(`No page rendered at ${base}, so the site has no context.`);

    return started;
  }

  async function content(path: string, init?: RequestInit) {
    rendered.delete(path);
    await get(toBasePath(path), init);
    if (!rendered.has(path)) {
      throw new Error(
        `No page rendered at ${path}: give the path in the site, decoded, as the server reads it.`,
      );
    }

    const found = rendered.get(path);
    return found && (JSON.parse(JSON.stringify(found)) as PageContent);
  }

  const fetchJson = async (path: string) => {
    const response = await get(toBasePath(path));
    if (!response.ok) throw new Error(`${path} answered ${response.status}.`);

    return response.json();
  };
  const siteData = (lang = "en") => fetchJson(toSiteDataPath(lang)) as Promise<SiteData>;
  const search = (query: string, lang = "en") =>
    fetchJson(`/_vuesho/search/${lang}?query=${encodeURIComponent(query)}`) as Promise<unknown[]>;

  return Object.assign(get, { prerenderer, build, context, content, siteData, search });
}

/** The content of a content page, as the browser receives it, for a request with `init`. */
export async function fetchContent(get: Served, path: string, init?: RequestInit) {
  const content = await get.content(path, init);
  if (content?.kind !== "content") throw new Error(`${path} has no content page.`);

  return content;
}

/**
 * What the server sends for a page: its content, and the values of the data routes of plugins it reads, by their paths,
 * which `createContentApp()` takes.
 */
export async function fetchSentPage(get: Served, path: string) {
  const content = await fetchContent(get, path);
  const data: Record<string, unknown> = {};
  for (const route of content.pageData.dataRoutes ?? []) {
    const response = await get(route);
    data[route] = await response.json();
  }

  return { content, data };
}

/** The plugins of the site, as the build reads them for the app, with those created from its sources. */
export async function listBuiltPlugins(app: Site): Promise<BuiltPlugins> {
  const { content, plugins } = app["~site"];
  const sources = new Map(listSources(content));
  return flatten(plugins, { getSources: () => sources }).map(toBuiltPlugin);
}
