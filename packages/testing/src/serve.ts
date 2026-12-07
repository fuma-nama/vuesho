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

// The server entry of a built site passes options, like `assets`, that the public signature leaves out.
export const createFetchHandler: (
  options: ServerOptions,
) => (request: Request) => Promise<Response> = createHandler;

// Not beside `createTestApp()`, since the packages that serve a site type-check this module without Vue's compiler,
// and that module imports the theme's `.vue` files.
export interface TestSite {
  theme: Theme;
  plugins?: readonly PluginThemeEntry[];
  routes?: readonly RouteRecord[];
}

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

export async function getSearchDialogProps(
  get: Served,
  lang: string,
): Promise<Record<string, unknown>> {
  return (await get.siteData(lang)).rootProps.search?.options ?? {};
}

type BuiltPlugins = NonNullable<ServerOptions["builtPlugins"]>;

export interface ServeOptions extends Partial<Omit<ServerOptions, "site" | "render" | "start">> {
  theme?: Pick<ServerOptions, "head" | "bodies"> & { plugins?: BuiltPlugins };
  app?: TestSite;
  html?: (content: PageContent | undefined, env: PageRenderEnv) => string;
  output?: Record<string, string>;
}

export interface Built extends BuildResult {
  files: Map<string, string | Uint8Array>;
}

export interface Served extends Get {
  prerenderer: Get;
  build: (options?: BuildOptions) => Promise<Built>;
  context: () => Promise<Context>;
  content: (path: string, init?: RequestInit) => Promise<PageContent | undefined>;
  siteData: (lang?: string) => Promise<SiteData>;
  search: (query: string, lang?: string) => Promise<unknown[]>;
}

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
  const rendered = new Map<string, PageContent | undefined>();
  const handlerOptions: ServerOptions = {
    assets: createClientBuild({ entry: "/assets/entry.js" }),
    ...rest,
    ...(theme && { head: theme.head, bodies: theme.bodies }),
    site: app,
    async render(env) {
      started = env.ctx;
      const { ctx, path, lang, fallback } = env;
      const notFound = fallback !== undefined;
      const page = toPageDataPath(notFound ? ctx.localizePath(lang, "/404") : path);
      const record = async (route: string) => {
        const value = await env.load(route);
        if (route === page) rendered.set(path, notFound ? undefined : (value as PageContent));
        return value;
      };
      const { peek, forget, canAnswer } = env.load;
      const load = Object.assign(record, { peek, forget, canAnswer }) as PageRenderEnv["load"];

      if (testApp) {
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
      if (env.root) return { html: await renderToString(createSSRApp(env.root)) };
      return { html: html(await load<PageContent>(page), env) };
    },
  };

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

export async function fetchContent(get: Served, path: string, init?: RequestInit) {
  const content = await get.content(path, init);
  if (content?.kind !== "content") throw new Error(`${path} has no content page.`);

  return content;
}

export async function fetchSentPage(get: Served, path: string) {
  const content = await fetchContent(get, path);
  const data: Record<string, unknown> = {};
  for (const route of content.pageData.dataRoutes ?? []) {
    const response = await get(route);
    data[route] = await response.json();
  }

  return { content, data };
}

export async function listBuiltPlugins(app: Site): Promise<BuiltPlugins> {
  const { content, plugins } = app["~site"];
  const sources = new Map(listSources(content));
  return flatten(plugins, { getSources: () => sources }).map(toBuiltPlugin);
}
