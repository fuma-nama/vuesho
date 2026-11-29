import type { AlgoliaOptions } from "../../../search";
import type { SearchLink, SharedProps, TagItem } from "vuesho/ui/contexts/search";

export { default } from "./AlgoliaSearchDialog.vue";

/** The slot `footer` renders in the footer of the dialog. */
export interface AlgoliaSearchDialogProps extends SharedProps {
  searchOptions: AlgoliaOptions;
  links?: SearchLink[];

  defaultTag?: string;
  tags?: TagItem[];

  /**
   * Shows the "Powered by Algolia" label, which is useful for users of the free tier.
   *
   * @defaultValue false
   */
  showAlgolia?: boolean;

  /**
   * Lets the reader clear the tag filter.
   *
   * @defaultValue false
   */
  allowClear?: boolean;
}
