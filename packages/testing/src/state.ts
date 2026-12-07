import { defineComponent, type App } from "vue";
import type { Theme } from "vuesho/client";
import type { RouteRecord } from "../../vuesho/src/app/app";
import { appStateKey, routerKey } from "../../vuesho/src/app/composables";
import type { PluginThemeEntry } from "../../vuesho/src/app/theme";
import type { PageContent } from "../../vuesho/src/site/types";
import { createContentPage, createTestApp, type ContentPageOptions } from "./app";

export interface TestStateOptions extends ContentPageOptions {
  url?: string;
  theme?: Theme;
  plugins?: readonly PluginThemeEntry[];
  routes?: readonly RouteRecord[];
  data?: Record<string, unknown>;
}

const Blank = defineComponent({ props: { page: Object }, setup: () => () => null });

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
