import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseSync } from "vite";
import type { PluginTheme } from "../../app/theme";
import { getRelativeSpecifier } from "./imports";
import { findThemeCopy, getCopyDir, isSlot, type Project } from "./project";

const THEME_MODULES = ["src/theme.ts", "src/theme.js"];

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

export interface SlotUse {
  theme: string;
  specifier: string;
  slots: Record<string, string>;
  wrapper?: LayoutWrapper;
}

interface LayoutWrapper {
  layout: string;
  key: string;
  file: string;
  code: string;
}

export function readSlotUse(project: Project, module: string): SlotUse | undefined {
  if (!isSlot(module)) return;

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
  const key = layout === "home" ? "home" : "default";

  return { theme, specifier, slots, wrapper: { layout, key, file, code } };
}
