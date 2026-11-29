// Copied from `packages/graphql/src/utils/load-schema.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import { buildClientSchema, GraphQLSchema, printSchema, type IntrospectionQuery } from "graphql";
import { readFileSync } from "node:fs";
import type { OperationExamples } from "../examples/load";
import type { PlaygroundOptions } from "../route";
import { buildSchemaFromSDL } from "./build";

/**
 * A schema of `input`: SDL text, the path or the URL of an SDL file, a list of them merged into one schema, an
 * introspection result, or a `GraphQLSchema`.
 */
export type GraphQLSchemaInput =
  | string
  | string[]
  | GraphQLSchema
  | IntrospectionQuery
  | { data: IntrospectionQuery };

/** A schema of `input`, as `createGraphQL()` loaded it, with its examples. */
export interface LoadedSchema {
  schema: GraphQLSchema;
  /** The SDL of the schema, which the app builds the schema from. */
  sdl: string;
  /** The examples of the operations of the schema, by `${kind}:${name}`. */
  examples: OperationExamples;
  /** The playground of the operations of the schema, from `playground` of `createGraphQL()`. */
  playground?: PlaygroundOptions;
}

function isURL(input: string): boolean {
  return /^https?:\/\//.test(input);
}

function isFilePath(input: string): boolean {
  return !input.includes("\n") && /\.(graphqls?|gql)$/i.test(input) && !isURL(input);
}

/**
 * Reads the GraphQL text of a file path or an `http(s)` URL, and calls `onRead` with the file. Any other input is
 * GraphQL text already.
 */
export async function readGraphQL(input: string, onRead?: (file: string) => void): Promise<string> {
  if (isURL(input)) {
    const res = await fetch(input);
    if (!res.ok) throw new Error(`failed to fetch ${input}: HTTP ${res.status}`);
    return await res.text();
  }

  if (!isFilePath(input)) return input;
  onRead?.(input);
  return readFileSync(input, "utf8");
}

/** Loads a schema of `input`, and gives it with its SDL. */
export async function loadSchema(
  input: GraphQLSchemaInput,
  onRead?: (file: string) => void,
): Promise<Omit<LoadedSchema, "examples">> {
  try {
    if (input instanceof GraphQLSchema) {
      return { schema: input, sdl: printSchema(input) };
    }

    if (Array.isArray(input) || typeof input === "string") {
      const parts = Array.isArray(input) ? input : [input];
      const sources = await Promise.all(parts.map((part) => readGraphQL(part, onRead)));
      const sdl = sources.join("\n\n");
      return { schema: buildSchemaFromSDL(sdl), sdl };
    }

    const introspection = "data" in input ? input.data : input;
    const schema = buildClientSchema(introspection);
    return { schema, sdl: printSchema(schema) };
  } catch (e) {
    throw new Error(
      `[Vuesho] Failed to load the GraphQL schema ${Array.isArray(input) || typeof input === "string" ? `"${input}"` : "of an introspection result"}.`,
      { cause: e },
    );
  }
}
