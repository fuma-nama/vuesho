import type { OperationExample } from "./examples/generate";

export interface GraphQLSchemaData {
  sdl: string;
  examples: Record<string, OperationExample[]>;
  links: GraphQLLinks;
  playground?: PlaygroundOptions;
}

/** The interactive playground of the operations of a schema, shown on their pages when `url` is set. */
export interface PlaygroundOptions {
  /** The GraphQL endpoint's URL, which receives operations over HTTP POST. */
  url?: string;
  /** Lets readers edit the endpoint URL, which otherwise shows as plain text. @defaultValue true */
  allowUrlEdit?: boolean;
  /**
   * The default request headers, shown as the first rows when the reader has no headers stored for the endpoint's
   * origin.
   */
  headers?: Record<string, string>;
  /**
   * The subscriptions endpoint: a `ws(s)://` URL uses the graphql-ws protocol, and an `http(s)://` URL uses GraphQL over
   * SSE.
   *
   * @defaultValue `url` with a `ws(s)://` scheme
   */
  subscriptionUrl?: string;
}

/** The pages of the named types and of the operations of a schema. */
export interface GraphQLLinks {
  /** The path of the page of a named type, by its name. */
  types: Record<string, string>;
  /** The path of the page of an operation, by `${kind}:${name}`. */
  operations: Record<string, string>;
}
