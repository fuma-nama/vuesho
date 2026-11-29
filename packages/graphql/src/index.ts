/**
 * GraphQL schemas as pages of a site, on the server. `createGraphQL()` loads the schemas and gives the sources of their
 * pages, which `graphqlPlugin()` renders.
 *
 * @module
 */
export {
  createGraphQL,
  graphqlPlugin,
  type CreateGraphQLOptions,
  type GraphQLPluginOptions,
  type GraphQLPluginTypes,
  type GraphQLServer,
  type GraphQLSourceOptions,
} from "./server";
export type { GraphQLSchemaInput, LoadedSchema } from "./schema/load";
export type { OperationExample } from "./examples/generate";
export type {
  GraphQLPageItem,
  GraphQLPageProps,
  OperationItem,
  OperationOutput,
  OutputEntry,
  OutputGroup,
  PageOutput,
  PagesBuilder,
  SchemaToPagesOptions,
  TypeItem,
  TypeOutput,
} from "./pages/builder";
export type { NamedTypeKind, OperationKind } from "./schema/schema";
