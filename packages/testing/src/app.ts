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

export interface TestPage {
  url: string;
  data: Record<string, unknown>;
  base?: string;
  lang?: string;
}

export const toAppSite = (site: TestSite) => ({
  // The layouts declare their slots on the `ThemeSlots` of `vuesho/client`, the built package, which types the themes
  // of the tests, while `resolveTheme()` of the source takes the `Theme` of the source.
  theme: resolveTheme(site.theme as never, site.plugins),
  routes: site.routes ?? [],
});

export const createServerLoad = (read: (path: string) => Promise<unknown>): Load =>
  Object.assign(read, { peek: () => undefined, forget() {}, canAnswer: async () => true }) as Load;

export async function createTestApp(site: TestSite, page: TestPage) {
  const { url, data, base = "/", lang = "en" } = page;
  const load =
    typeof window === "undefined"
      ? createServerLoad(async (path) => data[path])
      : createLoad(base, data);
  return { ...(await createApp(toAppSite(site), url, base, lang, load)), page };
}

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

export const createContentSite = (plugin: PluginThemeEntry): TestSite => ({
  theme: { extends: baseTheme, layouts: { default: Layout } },
  plugins: [plugin],
});

export interface ContentPageOptions {
  pages?: PageContent[];
  site?: Partial<SiteData>;
  lang?: string;
}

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

export const createContentApp = (
  plugin: PluginThemeEntry,
  content: PageContent,
  data?: Record<string, unknown>,
) => createTestApp(createContentSite(plugin), createContentPage(content, data));
