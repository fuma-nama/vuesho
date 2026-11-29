/**
 * The headless parts of the playground, so that a playground of your own drives them instead of copying them.
 *
 * @module
 */
import type { GraphQLInputType } from "graphql";
import { inputTypeToJsonSchema as toJsonSchema } from "@fumadocs/graphql/playground";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";

export {
  executeGraphQL,
  subscribeGraphQL,
  type PlaygroundRequest,
  type PlaygroundResult,
  type SubscriptionError,
  type SubscriptionHandlers,
} from "@fumadocs/graphql/playground";
export {
  usePlayground,
  useRequestValues,
  type ConnectionStatus,
  type LogEntry,
  type Playground,
  type PlaygroundResponse,
} from "./use-playground";

/**
 * The JSON Schema of an input type, for the form of its variables. Its type is the one of `@vuesho/api-docs`, so the
 * declarations of the build don't hold a copy of the types of JSON Schema.
 */
export const inputTypeToJsonSchema: (type: GraphQLInputType) => Exclude<JsonSchema, boolean> =
  toJsonSchema;
