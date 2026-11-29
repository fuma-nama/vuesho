/** The data route of the graph of a language, which `graphViewPlugin()` adds and `SiteGraph` reads. */
export const getGraphPath = (lang: string) => `/_graph-view/${lang}.json`;
