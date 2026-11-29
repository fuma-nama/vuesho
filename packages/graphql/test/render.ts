// Renders a GraphQL page on the server with the app of a site, whose theme gives the body of the pages of
// `graphqlPlugin()`. The page reads its schema and its links from the data route of the schema.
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

/** The data route of a schema of `apiDocumentsPlugin()`. */
const documentDataPath = (id: string) => `/_graphql/${id}.json`;

export { graphqlEntry };

export const storeFile = new URL("./fixtures/store.graphql", import.meta.url).pathname;
export const examplesFile = new URL("./fixtures/examples.graphql", import.meta.url).pathname;
export const sdl = readFileSync(storeFile, "utf8");

type Page = ReturnType<typeof createGraphQLRenderer>;

/**
 * The value of the data route of a schema, as the plugin makes it and the app receives it.
 */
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

/** The content of a page whose body is `<GraphQLPage>` with `props`, as the server sends it. */
export const graphqlContent = (props: GraphQLPageProps): PageContent => ({
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "API", dataRoutes: [documentDataPath(props.schema)] },
  toc: [],
  body: { type: "graphql", props },
});

/**
 * Renders `Page` as the body of a page with `props` on the server, with `data` as the value of the data route of its
 * schema. Without `data`, the site has no data route for the schema.
 */
export async function renderPage(
  Page: Page,
  props: GraphQLPageProps,
  data: GraphQLSchemaData | undefined,
): Promise<string> {
  const routes = data ? { [documentDataPath(props.schema)]: data } : {};
  const { app } = await createContentApp(graphqlEntry(Page), graphqlContent(props), routes);
  return renderToString(app);
}

/** A code block that renders at once, without a highlighter, with its title. */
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

/** The HTML without the comments that Vue renders, like the boundaries of fragments. */
export const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "");

/** The text content of HTML. */
export function text(html: string): string {
  return withoutComments(html)
    .replace(/<[^>]+>/g, "")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}
