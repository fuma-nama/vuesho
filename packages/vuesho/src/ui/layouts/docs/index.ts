import type { Component, HTMLAttributes } from "vue";
import type * as PageTree from "vuesho/page-tree";
import type { AIChatOptions, BaseLayoutProps, GetLayoutTabsOptions, LayoutTab } from "../shared";
import type { SidebarProps, SidebarProviderProps } from "./slots/sidebar";

export { default as DocsLayout } from "./DocsLayout.vue";

export interface DocsLayoutProps extends BaseLayoutProps {
  tree: PageTree.Root;
  sidebar?: SidebarOptions;
  tabMode?: "top" | "auto";
  tabs?: LayoutTab[] | GetLayoutTabsOptions | false;
  containerProps?: HTMLAttributes;
  aiChat?: AIChatOptions;
}

interface SidebarOptions extends SidebarProps, SidebarProviderProps {
  enabled?: boolean;
  banner?: string | Component;
  footer?: string | Component;
}

export { type DocsSlots, useDocsLayout } from "./client";
