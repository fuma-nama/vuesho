// Copied from `packages/graphql/src/utils/build-schema.ts` of Fumadocs.

import { buildSchema, type GraphQLSchema } from "graphql";

const cache = new Map<string, GraphQLSchema>();

export function buildSchemaFromSDL(sdl: string): GraphQLSchema {
  const cached = cache.get(sdl);
  if (cached) return cached;

  // Real schemas, like GitHub's, don't always pass validation, and they are documented as written.
  const schema = buildSchema(sdl, { assumeValidSDL: true, assumeValid: true, noLocation: true });

  if (cache.size >= 4) cache.delete(cache.keys().next().value!);
  cache.set(sdl, schema);

  return schema;
}
