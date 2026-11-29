// Renders an API page on the server with the app of a site, whose theme gives the body of the pages of
// `asyncapiPlugin()`. The page reads its document from the data route of the document.
import { renderToString } from "vue/server-renderer";
import type { PageContent } from "vuesho/config";
import { type PluginThemeEntry, createContentApp } from "@vuesho/testing/app";
import type { createAsyncAPIRenderer } from "../src/client";
import type { AsyncAPIPageProps } from "../src/pages/builder";
import theme from "../src/theme";
import type { AsyncAPIObject } from "../src/types";

/** The data route of a document of `apiDocumentsPlugin()`. */
const documentDataPath = (id: string) => `/_asyncapi/${id}.json`;

type Page = ReturnType<typeof createAsyncAPIRenderer>;

/** The theme of `asyncapiPlugin()` as a site receives it, with `Page` as the body of its pages when it is given. */
export const asyncapiEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "asyncapi",
  module: "@vuesho/asyncapi/theme",
  theme: Page ? { bodies: { asyncapi: Page } } : theme,
});

/** The content of a page whose body is `<AsyncAPIPage>` with `props`, as the server sends it. */
export const apiContent = (props: AsyncAPIPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.document)] },
  toc: [],
  body: { type: "asyncapi", props },
});

/**
 * Renders `Page` as the body of a page with `props` on the server, with `document` as the value of the data route of
 * `props.document`. Without `document`, the site has no such route.
 */
export async function renderPage(
  Page: Page,
  props: AsyncAPIPageProps,
  document: AsyncAPIObject | undefined,
): Promise<string> {
  const routes = document ? { [documentDataPath(props.document)]: { document } } : {};
  const { app } = await createContentApp(asyncapiEntry(Page), apiContent(props), routes);
  return renderToString(app);
}
