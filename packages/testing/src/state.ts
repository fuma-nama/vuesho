// The state and the router of the app of a site, for a test that mounts a component in them as a page of the site
// renders it. They are those of `createApp()` of `src/app/app.ts`, through `createTestApp()`.
import { defineComponent, type App } from "vue";
import type { Theme } from "vuesho/client";
import type { RouteRecord } from "../../vuesho/src/app/app";
import { appStateKey, routerKey } from "../../vuesho/src/app/composables";
import type { PluginThemeEntry } from "../../vuesho/src/app/theme";
import type { PageContent } from "../../vuesho/src/site/types";
import { createContentPage, createTestApp, type ContentPageOptions } from "./app";

export interface TestStateOptions extends ContentPageOptions {
  /** The URL of the page the app is at, a content page unless `pages` give its content. @defaultValue "/" */
  url?: string;
  /** The theme of the site, over one whose layout renders nothing. */
  theme?: Theme;
  plugins?: readonly PluginThemeEntry[];
  routes?: readonly RouteRecord[];
  /**
   * The values of the data routes of plugins, by their path, over those of the site and its pages. Another path is
   * requested with `fetch`, as in the browser.
   */
  data?: Record<string, unknown>;
}

const Blank = defineComponent({ props: { page: Object }, setup: () => () => null });

/** Creates the state and the router of the app at a page, and a function that provides them to an app. */
export async function createTestState(options: TestStateOptions = {}) {
  const { url = "/", theme = {}, plugins, routes, data, ...page } = options;
  const content: PageContent = {
    url,
    kind: "content",
    params: {},
    data: {},
    pageData: { title: "Page" },
    toc: [],
  };
  const { state, router } = await createTestApp(
    { theme: { extends: [{ layouts: { default: Blank } }, theme] }, plugins, routes },
    createContentPage(content, data, page),
  );
  const provide = (app: App) => app.provide(appStateKey, state).provide(routerKey, router);
  return { state, router, provide };
}
