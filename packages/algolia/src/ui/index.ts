// The search UI of Algolia: the composable that searches the index, and the dialog of the theme.
export { useAlgoliaSearch, type AlgoliaOptions, type BaseIndex } from "./search";
export {
  default as AlgoliaSearchDialog,
  type AlgoliaSearchDialogProps,
} from "./components/dialog/search-algolia";
