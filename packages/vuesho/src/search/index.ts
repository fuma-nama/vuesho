/**
 * What the search plugins share. The plugins of the engines are `vuesho/search/minisearch` (the default),
 * `vuesho/search/zbsearch` and `vuesho/search/flexsearch`.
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
