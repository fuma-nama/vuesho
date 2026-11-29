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
// The UI is a build of its own, so the app imports it by name, and a page has one copy.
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

/** Loads the data of the site in a language, like its page tree. */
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

/** The state of the app of a site in a language, with its theme and its custom pages. */
export async function createAppState(
  lang: string,
  load: Load,
  { theme, routes, build }: Pick<AppState, "theme" | "routes" | "build">,
): Promise<AppState> {
  const site = await loadSite(load, lang);
  const shown = shallowRef<ShownPage>();

  // `refresh()` of the router gives it new data of the site, like a new page tree, which the composables follow.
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

/** Renders the page on screen. A custom page receives its props, and the not found page reads the page with `usePage()`. */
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

/** Creates the app of a site at a URL, on the server and in the browser, with its resolved theme and its custom pages. */
export async function createApp(
  site: Pick<AppState, "theme" | "routes">,
  url: string,
  base: string,
  lang: string,
  load: Load,
  { fallback, build, root }: AppStart = {},
) {
  const state = await createAppState(lang, load, { ...site, build });
  // The path last announced, so that moving to another anchor of the same page isn't announced.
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
      // The app holds the data of one language, like its page tree, so a page in another language loads a new
      // document. The first page is the server's answer for its URL whatever its language, and asking again would loop.
      if (!first && resolveLanguage(state, path) !== state.lang) return;
      // Load the page and its components before it renders, so the server render and the first paint have them. Only
      // the first page, at the URL the app starts at, can be the not found page or the page of an error in its place.
      const firstFallback = first && path === router.currentRoute.value.path ? fallback : undefined;
      const shown = await loadPage(state, path, firstFallback);

      return (
        shown && {
          params: "params" in shown.page ? shown.page.params : {},
          // Adds the stylesheets of the page that the document lacks, and waits for them, as a first visit does. A
          // stylesheet that fails to load fails the navigation, which then loads the document.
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
    // Forgets the content of the page and the data routes it reads, with the not found page that a missing path shows.
    async reload(path) {
      state.load.forget(toPageDataPath(normalizeUrlPath(path)));
      state.load.forget(toPageDataPath(normalizeUrlPath(state.site.notFound)));
      for (const route of state.shown.value?.page.pageData.dataRoutes ?? [])
        state.load.forget(route);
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
    // The document already has the head of the first page.
    if (!from) return;
    const next = state.shown.value!.head;
    swapHead(head, next);
    head = next;

    // A navigation loads no document, so screen readers are told the title of the new page, by a live region.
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
        // Once the page is hydrated, apply what only the browser knows, like the stored color mode.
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
  // A Vapor component that loaded before the app, like one of the theme, runs in it (`vapor.ts`).
  if (!import.meta.env.SSR) setVaporApp(app);
  // The router hooks that `enhanceApp` adds run for the first page too.
  await enhanceApp?.({ app, router });

  // The `layoutProps` of the themes run once, in the context of the app, so they can `inject()` what `enhanceApp`
  // provided. A later theme wins over an earlier one, and the themes over the site, whose links stay first.
  const ofThemes = app.runWithContext(() => layoutProps.map((each) => each({ app, router })));
  const ofSite = state.layoutProps;

  state.layoutProps = computed(() =>
    mergeLayers<AppLayoutProps>([ofSite.value, ...ofThemes.map((props) => toValue(props))], {
      joinLists: true,
    }),
  );

  await router.start();
  announced = router.currentRoute.value.path;
  // On the server, there is no head when a hook sent the page to a file, since the response redirects there.
  head = state.shown.value?.head ?? [];

  return { app, router, state };
}
