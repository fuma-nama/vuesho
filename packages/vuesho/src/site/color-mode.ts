/** The color mode the reader picked, or `system` to follow the system. */
export type ColorModePreference = "light" | "dark" | "system";

/** Where the color mode applies on `<html>`: its class, or a `data-*` attribute, `light` or `dark`. */
export type ColorModeAttribute = "class" | `data-${string}`;

/** The light and dark modes of a site, `ui.colorMode` of the config. */
export type ColorModeOptions =
  | {
      /** The color mode until the reader picks one. @defaultValue "system" */
      default?: ColorModePreference;
      fixed?: false;
      /** The key that toggles light and dark when pressed alone, or `false` for none. @defaultValue "d" */
      hotKey?: string | false;
      /** The key of `localStorage` that keeps the reader's pick. @defaultValue "vuesho-color-mode" */
      storageKey?: string;
      /** Where the color mode applies on `<html>`: its class, or a `data-*` attribute. @defaultValue "class" */
      attribute?: ColorModeAttribute;
    }
  | {
      /** The color mode of every page. @defaultValue "system" */
      default?: ColorModePreference;
      /** Stops the reader from picking: the layouts have no switch, and a stored pick is ignored. */
      fixed: true;
      hotKey?: false;
      /** Where the color mode applies on `<html>`: its class, or a `data-*` attribute. @defaultValue "class" */
      attribute?: ColorModeAttribute;
    };

export function resolveColorMode(options: ColorModeOptions = {}): Required<ColorModeOptions> {
  const { default: mode = "system", attribute = "class" } = options;
  if (options.fixed) return { default: mode, fixed: true, hotKey: false, attribute };

  const { hotKey = "d", storageKey = "vuesho-color-mode" } = options;
  return { default: mode, fixed: false, hotKey, storageKey, attribute };
}
