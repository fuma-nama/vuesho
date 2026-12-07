import { renderToString } from "vue/server-renderer";
import type { PageContent } from "vuesho/config";
import { type PluginThemeEntry, createContentApp } from "@vuesho/testing/app";
import type { createAsyncAPIRenderer } from "../src/client";
import type { AsyncAPIPageProps } from "../src/pages/builder";
import theme from "../src/theme";
import type { AsyncAPIObject } from "../src/types";

const documentDataPath = (id: string) => `/_asyncapi/${id}.json`;

type Page = ReturnType<typeof createAsyncAPIRenderer>;

export const asyncapiEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "asyncapi",
  module: "@vuesho/asyncapi/theme",
  theme: Page ? { bodies: { asyncapi: Page } } : theme,
});

export const apiContent = (props: AsyncAPIPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.document)] },
  toc: [],
  body: { type: "asyncapi", props },
});

export async function renderPage(
  Page: Page,
  props: AsyncAPIPageProps,
  document: AsyncAPIObject | undefined,
): Promise<string> {
  const routes = document ? { [documentDataPath(props.document)]: { document } } : {};
  const { app } = await createContentApp(asyncapiEntry(Page), apiContent(props), routes);
  return renderToString(app);
}
