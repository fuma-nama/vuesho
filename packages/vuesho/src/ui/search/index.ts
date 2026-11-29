// The composables of a search dialog: the search of a function, of the search API of the site, and the highlighting of
// the query in the results.
export {
  useSearchFunction,
  useHighlightQuery,
  type UseSearchFunctionOptions,
  type SearchResult,
  type SearchResultItem,
  type SearchResultRecord,
  type SearchResultTable,
  type UseSearchFunctionReturn,
} from "./use-search";
export { useFetchSearch, type FetchOptions } from "./fetch";
