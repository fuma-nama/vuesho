import type { HTMLAttributes, VNodeChild } from "vue";
import type { SortedResult } from "vuesho/search";
import type { SearchResult, SearchResultRecord } from "../../../search";
import type { SharedProps } from "../../../contexts/search";

export { default as SearchDialog } from "./SearchDialog.vue";
export { default as SearchDialogHeader } from "./SearchDialogHeader.vue";
export { default as SearchDialogInput } from "./SearchDialogInput.vue";
export { default as SearchDialogClose } from "./SearchDialogClose.vue";
export { default as SearchDialogFooter } from "./SearchDialogFooter.vue";
export { default as SearchDialogOverlay } from "./SearchDialogOverlay.vue";
export { default as SearchDialogContent } from "./SearchDialogContent.vue";
export { default as SearchDialogList } from "./SearchDialogList.vue";
export { default as SearchDialogListTable } from "./SearchDialogListTable.vue";
export { default as SearchDialogListItem } from "./SearchDialogListItem.vue";
export { default as SearchDialogIcon } from "./SearchDialogIcon.vue";
export { default as TagsList } from "./TagsList.vue";
export { default as TagsListItem } from "./TagsListItem.vue";
export { useSearch, useTagsList } from "./context";

export type SearchItemType =
  | ((SortedResult<VNodeChild> | SearchResultRecord) & {
      external?: boolean;
    })
  | {
      id: string;
      type: "action";
      node: VNodeChild;
      onSelect: () => void;
    };

/** The dialog emits `update:open`, `update:search`, and `select` with the selected item. */
export interface SearchDialogProps extends SharedProps {
  search: string;
  isLoading?: boolean;
  /** The result of the last successful search, which `<SearchDialogList />` shows. */
  data?: SearchResult;
  /** The error of the last search, if it failed. `<SearchDialogList />` shows it above the results of `data`. */
  error?: Error;
}

/** The list emits `update:tag`. */
export interface TagsListProps extends /* @vue-ignore */ HTMLAttributes {
  tag?: string;
  allowClear?: boolean;
}
