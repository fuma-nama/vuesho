import { inject, type Component, type Ref } from "vue";
import { defaultContext, SearchKey } from "./context";

export { default as SearchOnly } from "./SearchOnly.vue";
export { default as SearchProvider } from "./SearchProvider.vue";

export interface HotKey {
  /** A text, or a component to render. */
  display: string | Component;

  /**
   * Key code or a function determining whether the key is pressed.
   */
  key: string | ((e: KeyboardEvent) => boolean);
}

/** The props every search dialog receives. A dialog emits `update:open` to open or close itself. */
export interface SharedProps {
  open: boolean;
}

export type SearchLink = [name: string, href: string];

export interface TagItem {
  name: string;
  value: string;
}

export interface SearchProviderProps {
  /** Custom links shown when the search is empty. */
  links?: SearchLink[];

  /**
   * Hotkeys that open the search dialog.
   *
   * @defaultValue Meta/Ctrl + K
   */
  hotKey?: HotKey[];

  /**
   * The search dialog, like the default one of `components/dialog/search-default` or the one of Algolia. Without it,
   * the search has no dialog.
   *
   * It receives the `open` prop and emits `update:open`. It can be loaded lazily with `defineAsyncComponent()`.
   */
  SearchDialog?: Component;

  /** Additional props passed to the dialog. */
  options?: Record<string, unknown>;
}

export interface SearchContextType {
  enabled: boolean;
  open: Readonly<Ref<boolean>>;
  hotKey: Readonly<Ref<HotKey[]>>;
  setOpenSearch: (value: boolean) => void;
}

export function useSearchContext(): SearchContextType {
  return inject(SearchKey, defaultContext);
}
