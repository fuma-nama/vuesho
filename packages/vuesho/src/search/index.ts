/**
 * What the search plugins share: their options, the default search index of a page, the indexes of the pages of a
 * language, the index routes of an engine and their values, and the options of the search and its dialog for the root
 * component. The plugins of the engines are `vuesho/search/minisearch` (the default), `vuesho/search/zbsearch` and
 * `vuesho/search/flexsearch`.
 *
 * @module
 */
export {
  buildIndexDefault,
  createIndexRoutes,
  getIndexValues,
  createSearchRootProps,
  toServiceDocument,
  syncIndexes,
  type IndexValues,
  type SearchOptions,
} from "./plugin";
export type { SearchFunction, SearchIndex, StaticSearch } from "./engine";
export type { SortedResult } from "./result";
