import type { SearchLink, SharedProps, TagItem } from "../../../contexts/search";

export { default } from "./DefaultSearchDialog.vue";

/** The slot `footer` renders in the footer of the dialog. */
export interface DefaultSearchDialogProps extends SharedProps {
  links?: SearchLink[];

  defaultTag?: string;
  tags?: TagItem[];

  /**
   * The URL of the search endpoint.
   *
   * @defaultValue the search API of the site in the language of the page, `/_vuesho/search/<lang>`
   */
  api?: string;

  /** How long to wait after typing before searching, in milliseconds. */
  delayMs?: number;

  /**
   * Lets the reader clear the tag filter.
   *
   * @defaultValue false
   */
  allowClear?: boolean;
}
