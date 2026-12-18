import type { I18nProviderProps } from "../../contexts/i18n";
import type { SearchProviderProps } from "../../contexts/search";

export { default as RootProvider } from "./RootProvider.vue";

interface SearchOptions extends SearchProviderProps {
  /**
   * Enables search.
   *
   * @defaultValue `true`
   */
  enabled?: boolean;
}

export interface ThemeOptions {
  /**
   * Enables the hot key of the color mode.
   *
   * @defaultValue true
   */
  enabled?: boolean;

  /**
   * The hotkey that toggles between the light and dark color modes. Pass `false` to disable it.
   *
   * It is ignored while typing in an editable element (like `<input />`), or when a dialog is open.
   *
   * @defaultValue `d`
   */
  hotKey?: string | ((e: KeyboardEvent) => boolean) | false;
}

export interface RootProviderProps {
  /** The `dir` option of Reka UI. */
  dir?: "rtl" | "ltr";

  /**
   * @remarks `SearchProviderProps`
   */
  search?: Partial<SearchOptions>;

  /** Options of the hotkey that toggles the color mode. */
  theme?: ThemeOptions;

  i18n?: I18nProviderProps;
}
