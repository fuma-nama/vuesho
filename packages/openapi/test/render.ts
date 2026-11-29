// Renders an API page on the server with the app of a site, whose theme gives the body of the pages of
// `openapiPlugin()`. The page reads its document from the data route of the document.
import { renderToString } from "vue/server-renderer";
import type { PageContent } from "vuesho/config";
import { type PluginThemeEntry, createContentApp } from "@vuesho/testing/app";
import type { createOpenAPIRenderer } from "../src/client";
import type { OpenAPIDocumentData } from "../src/route";
import { loadDocument } from "../src/document/load";
import type { OpenAPIPageProps } from "../src/pages/builder";
import theme from "../src/theme";
import type { Document } from "../src/types";

/** The data route of a document of `apiDocumentsPlugin()`. */
export const documentDataPath = (id: string) => `/_openapi/${id}.json`;

export const museum = new URL("./fixtures/museum.yaml", import.meta.url).pathname;

type Page = ReturnType<typeof createOpenAPIRenderer>;

/** The theme of `openapiPlugin()` as a site receives it, with `Page` as the body of its pages when it is given. */
export const openapiEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "openapi",
  module: "@vuesho/openapi/theme",
  theme: Page ? { bodies: { openapi: Page } } : theme,
});

/** The value of the data route of a document. */
export async function documentData(document: Document | string): Promise<OpenAPIDocumentData> {
  const bundled = typeof document === "string" ? await loadDocument(document, "test") : document;
  return { document: bundled };
}

/** The content of a page whose body is `<OpenAPIPage>` with `props`, as the server sends it. */
export const apiContent = (props: OpenAPIPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.document)] },
  toc: [],
  body: { type: "openapi", props },
});

/**
 * Renders `Page` as the body of a page with `props` on the server, with `data` as the value of the data route of
 * `props.document`. Without `data`, the site has no such route.
 */
export async function renderPage(
  Page: Page,
  props: OpenAPIPageProps,
  data: OpenAPIDocumentData | undefined,
): Promise<string> {
  const routes = data ? { [documentDataPath(props.document)]: data } : {};
  const { app } = await createContentApp(openapiEntry(Page), apiContent(props), routes);
  return renderToString(app);
}
