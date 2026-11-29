// Copied from `packages/graphql/src/utils/build-schema.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import { buildSchema, type GraphQLSchema } from "graphql";

// A schema is immutable, so the pages of one schema share it.
const cache = new Map<string, GraphQLSchema>();

/**
 * Builds a `GraphQLSchema` from SDL, with its type extensions, like `extend type Query`.
 */
export function buildSchemaFromSDL(sdl: string): GraphQLSchema {
  const cached = cache.get(sdl);
  if (cached) return cached;

  // The SDL is documented as it is written, and real schemas, like GitHub's, don't always pass validation. Nothing
  // reads the locations of the nodes of the schema.
  const schema = buildSchema(sdl, { assumeValidSDL: true, assumeValid: true, noLocation: true });

  // A page renders one schema at a time, so the cache is small.
  if (cache.size >= 4) cache.delete(cache.keys().next().value!);
  cache.set(sdl, schema);

  return schema;
}
