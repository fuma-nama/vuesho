/**
 * The path of the data route of the document `id` of the pages of the source `source`, which the plugin `name` of the
 * integration serves. A site of one source has no source keys, so its documents are at their IDs alone.
 */
export const getDocumentDataPath = (name: string, source: string | undefined, id: string) =>
  `/_${name}/${source === undefined ? "" : `${source}/`}${id}.json`;
