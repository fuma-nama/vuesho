export const getDocumentDataPath = (name: string, source: string | undefined, id: string) =>
  `/_${name}/${source === undefined ? "" : `${source}/`}${id}.json`;
