import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  onMounted,
  shallowReactive,
  shallowRef,
  toValue,
  type Component,
  type Ref,
  type ShallowRef,
} from "vue";
import { deserializePageTree } from "./page-tree";
import type { HeadTag } from "../site/head";
import { mergeLayers } from "../site/merge";
import { resolveLanguage, toLocaleRules, toPagePath, toPageUrl } from "../i18n/locale";
import { createColorMode, type ColorModeState } from "./color-mode";
import { appStateKey, routerKey, useAppState } from "./composables";
import type { Load } from "./data-routes";
import { deserializeLayoutProps, type AppLayoutProps } from "./layout-props";
import { loadPage, type ShownPage } from "./load-page";
import { forgetPagesOfModule, pageHotUpdateListeners } from "./page-hot-update";
import { addLink, swapHead } from "./head";
import { normalizeUrlPath } from "../routes/paths";
import { toPageDataPath, toSiteDataPath, type Fallback, type SiteData } from "../pages/app-data";
import type { PageTree } from "../site/types";
import { VueshoError } from "../site/error";
import { createRouter } from "./router";
import type { ResolvedTheme } from "./theme";
import { setVaporApp } from "./vapor";

type AppSite = Omit<SiteData, "tree"> & { tree: PageTree.Root };

async function loadSite(load: Load, lang: string): Promise<AppSite> {
  const site = await load<SiteData>(toSiteDataPath(lang));
  if (!site) throw new VueshoError("The data of the site failed to load.");
  return { ...site, tree: deserializePageTree(site.tree) };
}

/** A custom page of the site, by the path of its page route. */
export interface RouteRecord {
  path: string;
  component: () => Promise<{ default: Component }>;
}

export interface AppState {
  lang: string;
  site: AppSite;
  theme: ResolvedTheme;
  routes: readonly RouteRecord[];
  shown: ShallowRef<ShownPage | undefined>;
  load: Load;
  /** The app starts the color mode once it is mounted. */
  colorMode: ColorModeState;
  /** The layout props of the site, with those of the themes over them once the app runs their `layoutProps`. */
  layoutProps: Readonly<Ref<AppLayoutProps>>;
  /** In the browser of a built site, the URL of the entry of the app, which the data of each page names. */
  build?: string;
}

/** How the app starts at its URL. */
export interface AppStart {
  /** Shows the not found page, or the page of an error, in place of the page of the URL. */
  fallback?: Fallback;
  /** The URL of the entry of the app, in the browser. */
  build?: string;
  /** Renders this in place of the site's root and its page, like the server renders the outputs of a page. */
  root?: Component;
}

export async function createAppState(
  lang: string,
  load: Load,
  { theme, routes, build }: Pick<AppState, "theme" | "routes" | "build">,
): Promise<AppState> {
  const site = await loadSite(load, lang);
  const shown = shallowRef<ShownPage>();

  const state: AppState = shallowReactive({
    lang,
    site,
    theme,
    routes,
    shown,
    load,
    colorMode: createColorMode(site.colorMode, () => shown.value?.page.pageData.colorMode),
    layoutProps: computed(() => deserializeLayoutProps(state.site.layoutProps)),
    build,
  });

  return state;
}

const PageView = /* @__PURE__ */ defineComponent({
  name: "PageView",
  setup() {
    const { shown } = useAppState();

    return () => {
      const current = shown.value;
      if (!current) return null;

      const { page, component } = current;
      if (page.kind === "custom") return h(component, page.props);
      if (page.kind === "not-found" || page.kind === "error") return h(component);
      return h(component, { page });
    };
  },
});

export async function createApp(
  site: Pick<AppState, "theme" | "routes">,
  url: string,
  base: string,
  lang: string,
  load: Load,
  { fallback, build, root }: AppStart = {},
) {
  const state = await createAppState(lang, load, { ...site, build });
  let announced: string | undefined;
  let head: HeadTag[] = [];

  const rules = toLocaleRules(state.site);
  const router = createRouter({
    base,
    url,
    toPath: (url) => toPagePath(rules, url, lang),
    toUrl: (path) => toPageUrl(rules, path, lang),
    trailingSlash: import.meta.env.VUESHO_TRAILING_SLASH,
    async load(path, first) {
      if (!first && resolveLanguage(state, path) !== state.lang) return;
      const isStartingPage = first && path === router.currentRoute.value.path;
      const shown = await loadPage(state, path, isStartingPage ? fallback : undefined);

      return (
        shown && {
          params: "params" in shown.page ? shown.page.params : {},
          prepare: async () => {
            if (typeof document === "undefined") return;
            await Promise.all(shown.css.map((href) => addLink("stylesheet", href)));
          },
          show: () => {
            state.shown.value = shown;
          },
        }
      );
    },
    async reload(path) {
      state.load.forget(toPageDataPath(normalizeUrlPath(path)));
      state.load.forget(toPageDataPath(normalizeUrlPath(state.site.notFound)));
      for (const route of state.shown.value?.page.pageData.dataRoutes ?? []) {
        state.load.forget(route);
      }
      state.load.forget(toSiteDataPath(state.lang));
      state.site = await loadSite(state.load, state.lang);
    },
  });

  if (import.meta.hot && !import.meta.env.SSR) {
    pageHotUpdateListeners.add((file) => {
      if (!forgetPagesOfModule(state, file)) return;
      router.refresh().catch((error) => {
        console.error(error);
        window.location.reload();
      });
    });
  }

  router.afterEach((to, from) => {
    if (!from) return;
    const next = state.shown.value!.head;
    swapHead(head, next);
    head = next;

    if (to.path !== announced) {
      let region = document.getElementById("vuesho-announcer");
      if (!region) {
        region = document.createElement("div");
        region.id = "vuesho-announcer";
        region.setAttribute("aria-live", "polite");
        region.setAttribute("aria-atomic", "true");
        region.style.cssText =
          "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap";

        document.body.append(region);
      }

      region.textContent = document.title;
    }

    announced = to.path;
  });

  const { Root, enhanceApp, layoutProps } = state.theme;
  const app = createSSRApp(
    defineComponent({
      name: "VueshoApp",
      setup() {
        onMounted(() => {
          app.onUnmount(state.colorMode.start());
          router.mounted();
        });

        if (root) return () => h(root);
        return () => (Root ? h(Root, null, { default: () => h(PageView) }) : h(PageView));
      },
    }),
  );

  app.provide(appStateKey, state);
  app.provide(routerKey, router);
  if (!import.meta.env.SSR) setVaporApp(app);
  await enhanceApp?.({ app, router });

  const ofThemes = app.runWithContext(() => layoutProps.map((each) => each({ app, router })));
  const ofSite = state.layoutProps;

  state.layoutProps = computed(() =>
    mergeLayers<AppLayoutProps>([ofSite.value, ...ofThemes.map((props) => toValue(props))], {
      joinLists: true,
    }),
  );

  await router.start();
  announced = router.currentRoute.value.path;
  head = state.shown.value?.head ?? [];

  return { app, router, state };
}
