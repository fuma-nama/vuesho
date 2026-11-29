// The app of a site in a test, made by `createApp()` of `src/app/app.ts` as the app of a site is, with the theme, the
// plugins and the data routes of the test. The same module runs on the server, in the global setup of a hydration
// test (`render.ts`), and in the browser (`hydrate.ts`), so both render the same page.
import { defineComponent, h, type App, type PropType } from "vue";
import { renderToString, type SSRContext } from "vue/server-renderer";
import type { ContentPage } from "vuesho/client";
import { createApp } from "../../vuesho/src/app/app";
import { createLoad, type Load } from "../../vuesho/src/app/data-routes";
import { resolveTheme, type PluginThemeEntry } from "../../vuesho/src/app/theme";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../vuesho/src/pages/app-data";
import type { PageContent } from "../../vuesho/src/site/types";
import { baseTheme } from "../../vuesho/src/theme";
import type { ServerRender } from "./render";
import type { TestSite } from "./serve";

export type { PluginThemeEntry };

export type { TestSite };

/** The page the app starts at, with what the server answers for the data routes. */
export interface TestPage {
  url: string;
  /** The values of the data routes, by their path. A path without a value has none, as the server answers a 404. */
  data: Record<string, unknown>;
  /** @defaultValue "/" */
  base?: string;
  /** @defaultValue "en" */
  lang?: string;
}

/** The site as `createApp()` takes it: its theme resolved with the themes of its plugins, and its custom pages. */
export const toAppSite = (site: TestSite) => ({
  // The layouts declare their slots on the `ThemeSlots` of `vuesho/client`, the built package, which types the themes
  // of the tests, while `resolveTheme()` of the source takes the `Theme` of the source.
  theme: resolveTheme(site.theme as never, site.plugins),
  routes: site.routes ?? [],
});

/** The data routes as the server reads them: it answers every path itself and sends what a page read with it. */
export const createServerLoad = (read: (path: string) => Promise<unknown>): Load =>
  Object.assign(read, { peek: () => undefined, forget() {}, canAnswer: async () => true }) as Load;

/**
 * Creates the app of a site at a page. On the server it reads the data routes as the server does, and in the browser
 * as the app of a site does, from what the server sent with the page.
 */
export async function createTestApp(site: TestSite, page: TestPage) {
  const { url, data, base = "/", lang = "en" } = page;
  const load =
    typeof window === "undefined"
      ? createServerLoad(async (path) => data[path])
      : createLoad(base, data);
  return { ...(await createApp(toAppSite(site), url, base, lang, load)), page };
}

/**
 * Renders apps on the server, each with the warnings it logged, the modules it used, and the page the browser hydrates
 * with. An app that fails gives its error, so the others still render.
 */
export async function renderApps(
  apps: Record<string, () => Promise<{ app: App; page?: TestPage }>>,
): Promise<Record<string, ServerRender>> {
  const results: Record<string, ServerRender> = {};
  const { warn, error } = console;

  for (const [name, create] of Object.entries(apps)) {
    const warnings: string[] = [];
    const record = (...args: unknown[]) => void warnings.push(args.map(String).join(" "));
    console.warn = record;
    console.error = record;

    try {
      const { app, page } = await create();
      app.config.warnHandler = (message) => void warnings.push(message);
      // Vue records in the context the `.vue` files the render used. The server of a site links them from the document.
      const context: SSRContext = {};
      const html = await renderToString(app, context);
      results[name] = { html, warnings, modules: [...(context.modules ?? [])], page };
    } catch (cause) {
      results[name] = { html: "", warnings, modules: [], error: String((cause as Error).stack) };
    } finally {
      console.warn = warn;
      console.error = error;
    }
  }

  return results;
}

const siteData: SiteData = {
  site: { name: "Vuesho" },
  dir: "ltr",
  layoutProps: {},
  rootProps: {},
  tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
  colorMode: {
    default: "system",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  },
  notFound: "/404",
};

const Layout = defineComponent({
  props: { page: { type: Object as PropType<ContentPage>, required: true } },
  setup: (props) => () => h("main", [h("h1", props.page.pageData.title), h(props.page.Content)]),
});

/**
 * The site of a page whose body comes from the theme of a plugin, like a page of Notion, for the tests of the packages
 * built on Vuesho. Its own theme builds on the theme its plugin brings.
 */
export const createContentSite = (plugin: PluginThemeEntry): TestSite => ({
  theme: { extends: baseTheme, layouts: { default: Layout } },
  plugins: [plugin],
});

export interface ContentPageOptions {
  /** The content of the other pages the app can show, as the server gives it. */
  pages?: PageContent[];
  /** The site data of the language, over that of a site with no pages. */
  site?: Partial<SiteData>;
  /** @defaultValue "en" */
  lang?: string;
}

/**
 * The page the server sent, with the data of the site, and the values of the data routes of plugins the page reads, by
 * their paths.
 */
export const createContentPage = (
  content: PageContent,
  data: Record<string, unknown> = {},
  { pages = [], site, lang = "en" }: ContentPageOptions = {},
): TestPage => ({
  url: content.url,
  lang,
  data: {
    [toSiteDataPath(lang)]: { ...siteData, ...site },
    ...Object.fromEntries([content, ...pages].map((page) => [toPageDataPath(page.url), page])),
    ...data,
  },
});

/** Creates the app of a page, with the theme of the plugin that renders its body. */
export const createContentApp = (
  plugin: PluginThemeEntry,
  content: PageContent,
  data?: Record<string, unknown>,
) => createTestApp(createContentSite(plugin), createContentPage(content, data));
