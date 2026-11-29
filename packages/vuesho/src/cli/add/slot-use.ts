// How the site gives the copy of a slot of a layout to the slots it replaces: the theme for a part of every layout, and
// a wrapper of the layout for a part of one.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseSync } from "vite";
import type { PluginTheme } from "../../app/theme";
import { getRelativeSpecifier } from "./imports";
import { findThemeCopy, getCopyDir, isSlot, type Project } from "./project";

// A site loads the first theme module of these that exists, as `vite/theme.ts` finds them.
const THEME_MODULES = ["src/theme.ts", "src/theme.js"];

/**
 * The slots that the components of the slots of a layout replace, by the names they are exported by, which the theme
 * and the components of the layouts share. A `Container` replaces `page-container` under `page/slots`, and
 * `layout-container` elsewhere. The providers of a slot, like `SidebarProvider`, are no part of their own. The theme
 * of a plugin fills the slots of every layout of `vuesho`, so its type names them all, and `tab-dropdown` is the part of
 * the flux layout of `@vuesho/flux`, which a copy from that package fills.
 */
const THEME_SLOTS: Record<string, keyof NonNullable<PluginTheme["slots"]> | "tab-dropdown"> = {
  Header: "header",
  Sidebar: "sidebar",
  SidebarTrigger: "sidebar-trigger",
  SidebarCollapseTrigger: "sidebar-collapse-trigger",
  SidebarDrawer: "sidebar-drawer",
  TabDropdown: "tab-dropdown",
  HeaderActions: "actions",
  ThemeSwitch: "color-mode-switch",
  SearchTrigger: "search-trigger-sm",
  FullSearchTrigger: "search-trigger-full",
  LanguageSelect: "language-select",
  LanguageSelectText: "language-select-text",
  Breadcrumb: "breadcrumb",
  Footer: "footer",
  TOC: "toc",
  TOCPopover: "toc-popover",
  TOCDropdown: "toc-dropdown",
};

/** How the site gives the copy of a slot of a layout to the slots it replaces. */
export interface SlotUse {
  /** The theme module the site loads. */
  theme: string;
  /** The specifier the theme module imports the copy by. */
  specifier: string;
  /** The component of the copy for each slot, like `{ sidebar: "Sidebar" }`. */
  slots: Record<string, string>;
  /**
   * The wrapper of the layout that fills the slots of a part of one layout, like the header of `home`, and that the
   * theme sets as the layout. The slots of the theme reach every layout that has the part, where the part of another
   * layout fails, so the theme fills only those of `layouts/shared`.
   */
  wrapper?: LayoutWrapper;
}

interface LayoutWrapper {
  /** The layout, like `home`. */
  layout: string;
  /** The key of `layouts` of the theme that renders the pages of the layout. */
  key: string;
  /** The file of the wrapper, beside the theme module, so it imports the copy by the same specifier. */
  file: string;
  code: string;
}

/** How the site uses the copy of a module, or `undefined` for a module that fills no slot. */
export function readSlotUse(project: Project, module: string): SlotUse | undefined {
  if (!isSlot(module)) return;

  // The copy has the slot's module, as the package does, which exports each component of the slot by its name.
  const index = path.join(getCopyDir(project, project.packageName, module), "index.ts");
  const { module: record } = parseSync(index, readFileSync(index, "utf8"));
  const slots: Record<string, string> = {};
  for (const { entries } of record.staticExports) {
    for (const { importName, exportName } of entries) {
      const name = exportName.name;
      if (importName.name !== "default" || !name) continue;

      const container = module.includes("/page/slots/") ? "page-container" : "layout-container";
      const slot = name === "Container" ? container : THEME_SLOTS[name];
      if (slot) slots[slot] = name;
    }
  }
  if (Object.keys(slots).length === 0) return;

  const loaded = THEME_MODULES.find((file) => existsSync(path.join(project.root, file)));
  const theme = path.join(project.root, loaded ?? THEME_MODULES[0]!);
  const specifier = getRelativeSpecifier(theme, getCopyDir(project, project.packageName, module));

  const layout = /^layouts\/(\w+)\//.exec(module)?.[1];
  if (!layout || layout === "shared") return { theme, specifier, slots };

  const name = layout[0]!.toUpperCase() + layout.slice(1);
  const file = path.join(path.dirname(theme), `${name}Page.vue`);
  // A site with a copy of the theme renders the copy of the layout.
  const layoutCopy = findThemeCopy(project, `vuesho/layouts/${layout}`);
  const layoutSpecifier = layoutCopy
    ? getRelativeSpecifier(file, layoutCopy)
    : `vuesho/layouts/${layout}`;
  const templates = Object.entries(slots).map(
    ([slot, component]) =>
      `    <template #${slot}="props"><${component} v-bind="props" /></template>`,
  );
  const code = `<script setup lang="ts">
import type { ContentPage } from "vuesho/client";
import ${name}Layout from "${layoutSpecifier}";
import { ${Object.values(slots).join(", ")} } from "${specifier}";

defineProps<{ page: ContentPage }>();
</script>

<template>
  <${name}Layout :page="page">
${templates.join("\n")}
  </${name}Layout>
</template>
`;
  // The key of the layout in the default theme: `home` for the home layout, and `default` for `docs`, which a site
  // replaces with another layout of the docs family.
  const key = layout === "home" ? "home" : "default";

  return { theme, specifier, slots, wrapper: { layout, key, file, code } };
}
