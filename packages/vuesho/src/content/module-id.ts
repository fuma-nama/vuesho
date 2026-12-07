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
