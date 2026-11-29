// A port of `src/ui` of `@fumadocs/graphql`.
import { createGraphQLRenderer, type CreateGraphQLRendererOptions } from "@vuesho/graphql/client";
import { Operation } from "./operation";
import { GraphQLSchemaView } from "./schema-ui";
import { TypeDocs } from "./type-docs";
import Layout from "./Layout.vue";

export type {
  GraphQLLinks,
  GraphQLPageProps,
  PageOperationProps as OperationProps,
  PageTypeProps as TypeDocsProps,
} from "@vuesho/graphql/client";
export {
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
  type CodeUsageData,
  type CodeUsageGenerator,
  type CodeUsageGeneratorRegistry,
} from "@vuesho/graphql/client";

export interface CreateGraphQLPageOptions extends Omit<CreateGraphQLRendererOptions, "components"> {
  /**
   * Replaces parts of the UI, like the ones copied with the CLI of Vuesho.
   */
  components?: Partial<CreateGraphQLRendererOptions["components"]>;
}

/**
 * Creates `<GraphQLPage />`, the body of the pages of `graphqlPlugin()`, with your options. The theme of the site names
 * it with `bodies: { graphql: () => import("./graphql-page").then((mod) => mod.GraphQLPage) }`.
 */
export function createGraphQLPage(
  options: CreateGraphQLPageOptions = {},
): ReturnType<typeof createGraphQLRenderer> {
  return createGraphQLRenderer({
    ...options,
    components: { SchemaUI: GraphQLSchemaView, Operation, TypeDocs, Layout, ...options.components },
  });
}
