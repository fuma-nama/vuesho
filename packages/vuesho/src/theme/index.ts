import type { Theme } from "vuesho/client";
import type { ThemeOptions } from "vuesho/internal";
import type { Site } from "vuesho/config";

export { default as baseTheme } from "./base";
export { default as Root } from "./Root.vue";
export { default as HomeShell } from "./HomeShell.vue";
export { defineDefaultSearchDialog, type SearchPluginDialogProps } from "./search/dialog";
export { createIndexSearch, useIndexSearch } from "./search/use-index-search";
export { toTocItems } from "vuesho/internal";
export { createDocsFamilyLayout } from "./layouts/docs-family";
export type { LayoutSlots, PartSlots, ThemeSlotsOf } from "./layouts/layout-slots";

/**
 * Defines a theme. Pass the site's type, as in `defineTheme<typeof app>({ ... })` with a type-only import of
 * `vuesho.config`, to check `layouts` and `views` against the content and the plugins.
 */
export function defineTheme<A extends Site<any, any> = never>(theme: ThemeOptions<A>): Theme {
  // The parameter's type has already checked the layouts and views against the site, so the cast only drops the site.
  return theme as Theme;
}
