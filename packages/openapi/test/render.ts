import { renderToString } from "vue/server-renderer";
import type { PageContent } from "vuesho/config";
import { type PluginThemeEntry, createContentApp } from "@vuesho/testing/app";
import type { createOpenAPIRenderer } from "../src/client";
import type { OpenAPIDocumentData } from "../src/route";
import { loadDocument } from "../src/document/load";
import type { OpenAPIPageProps } from "../src/pages/builder";
import theme from "../src/theme";
import type { Document } from "../src/types";

export const documentDataPath = (id: string) => `/_openapi/${id}.json`;

export const museum = new URL("./fixtures/museum.yaml", import.meta.url).pathname;

type Page = ReturnType<typeof createOpenAPIRenderer>;

export const openapiEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "openapi",
  module: "@vuesho/openapi/theme",
  theme: Page ? { bodies: { openapi: Page } } : theme,
});

export async function documentData(document: Document | string): Promise<OpenAPIDocumentData> {
  const bundled = typeof document === "string" ? await loadDocument(document, "test") : document;
  return { document: bundled };
}

export const apiContent = (props: OpenAPIPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.document)] },
  toc: [],
  body: { type: "openapi", props },
});

export async function renderPage(
  Page: Page,
  props: OpenAPIPageProps,
  data: OpenAPIDocumentData | undefined,
): Promise<string> {
  const routes = data ? { [documentDataPath(props.document)]: data } : {};
  const { app } = await createContentApp(openapiEntry(Page), apiContent(props), routes);
  return renderToString(app);
}
