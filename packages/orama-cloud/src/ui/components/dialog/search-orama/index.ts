import type { OramaCloudOptions } from "../../../search";
import type { SearchLink, SharedProps, TagItem } from "vuesho/ui/contexts/search";

export { default } from "./OramaSearchDialog.vue";

/** The slot `footer` renders in the footer of the dialog. */
export interface OramaSearchDialogProps extends SharedProps {
  links?: SearchLink[];
  client: OramaCloudOptions["client"];
  searchOptions?: OramaCloudOptions["params"];
  index?: OramaCloudOptions["index"];

  defaultTag?: string;
  tags?: TagItem[];

  /**
   * Shows the "Powered by Orama" label.
   *
   * @defaultValue true
   */
  showOrama?: boolean;

  /**
   * Lets the reader clear the tag filter.
   *
   * @defaultValue false
   */
  allowClear?: boolean;
}
