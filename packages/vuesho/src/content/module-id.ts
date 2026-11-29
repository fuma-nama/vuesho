// A file of a collection is a module of each collection that lists it, named with the query of the collection, like
// `content/index.md?collection=content`, as Fumadocs MDX names it with `?collection=`. A file in two collections then
// compiles once for each, with the options and the schema of each.

/**
 * The key has no character with a meaning in a query, like `&` or `=` (`createCollector()` of `content/collections.ts`),
 * so it stays as written.
 */
export const formatCollectionQuery = (key: string) => `collection=${key}`;

export function readModuleId(id: string): { file: string; collection?: string } {
  const at = id.indexOf("?");
  if (at < 0) return { file: id };
  return {
    file: id.slice(0, at),
    collection: new URLSearchParams(id.slice(at + 1)).get("collection") ?? undefined,
  };
}

export const PAGE_MODULE = /\.md(\?collection=[^&]*)?$/;
