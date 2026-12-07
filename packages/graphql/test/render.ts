import { readFileSync } from "node:fs";
import { defineComponent, h, type PropType } from "vue";
import { renderToString } from "vue/server-renderer";
import { createSite, type PageContent } from "vuesho/config";
import type { CodeBlockProps } from "vuesho/ui/components/codeblock";
import { serve } from "@vuesho/testing/serve";
import { createContentApp } from "@vuesho/testing/app";
import type { createGraphQLRenderer } from "../src/client";
import type { OperationExamples } from "../src/examples/load";
import type { GraphQLPageProps } from "../src/pages/builder";
import { loadSchema } from "../src/schema/load";
import type { GraphQLLinks, GraphQLSchemaData } from "../src/route";
import { graphqlEntry } from "./entry";

const documentDataPath = (id: string) => `/_graphql/${id}.json`;

export { graphqlEntry };

export const storeFile = new URL("./fixtures/store.graphql", import.meta.url).pathname;
export const examplesFile = new URL("./fixtures/examples.graphql", import.meta.url).pathname;
export const sdl = readFileSync(storeFile, "utf8");

type Page = ReturnType<typeof createGraphQLRenderer>;

export async function schemaData(
  text = sdl,
  examples: OperationExamples = {},
  links: GraphQLLinks = { types: {}, operations: {} },
): Promise<GraphQLSchemaData> {
  const get = serve(
    createSite({ files: [] }).plugins({
      name: "test:schema",
      routes({ createDataRoute }) {
        createDataRoute({
          path: "/schema.json",
          async load() {
            const { sdl } = await loadSchema(text);
            return { sdl, examples, links } satisfies GraphQLSchemaData;
          },
        });
      },
    }),
  );
  return (await get("/schema.json")).json();
}

export const graphqlContent = (props: GraphQLPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.schema)] },
  toc: [],
  body: { type: "graphql", props },
});

export async function renderPage(
  Page: Page,
  props: GraphQLPageProps,
  data: GraphQLSchemaData | undefined,
): Promise<string> {
  const routes = data ? { [documentDataPath(props.schema)]: data } : {};
  const { app } = await createContentApp(graphqlEntry(Page), graphqlContent(props), routes);
  return renderToString(app);
}

export const CodeBlock = defineComponent({
  props: {
    lang: { type: String, required: true },
    code: { type: String, required: true },
    codeblock: { type: Object as PropType<CodeBlockProps>, default: undefined },
  },
  setup(props) {
    return () =>
      h("figure", [
        props.codeblock?.title ? h("figcaption", props.codeblock.title) : null,
        h("pre", { "data-lang": props.lang }, [h("code", props.code)]),
      ]);
  },
});

export const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "");

export function text(html: string): string {
  return withoutComments(html)
    .replace(/<[^>]+>/g, "")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}
