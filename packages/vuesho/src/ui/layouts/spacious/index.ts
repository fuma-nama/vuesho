import type { Component, HTMLAttributes, VNodeChild } from "vue";
import type * as PageTree from "vuesho/page-tree";
import type {
  AIChatOptions,
  BaseLayoutProps,
  BaseParts,
  BaseSlots,
  GetLayoutTabsOptions,
  LayoutTab,
} from "../shared";
import type { SidebarProps, SidebarProviderProps } from "./slots/sidebar";

export { default as DocsLayout } from "./DocsLayout.vue";
export { useSpaciousLayout } from "./context";

/** The slots of the layout. The page is the default slot, and each other slot replaces a part. */
export interface DocsSlots extends BaseSlots {
  default?: () => VNodeChild;
  header?: (props: HTMLAttributes) => VNodeChild;
  /** The actions at the top right of the page panel. */
  actions?: (props: HTMLAttributes) => VNodeChild;
  sidebar?: (props: SidebarProps) => VNodeChild;
  /** The sidebar on small screens. */
  "sidebar-drawer"?: (props: HTMLAttributes) => VNodeChild;
}

/** The parts of the layout. Each renders its slot, or the part of Fumadocs UI. */
export interface DocsParts extends BaseParts {
  header: Component;
  actions: Component;
  sidebar: {
    main: Component;
    drawer: Component;
  };
}

/** The page is the default slot. */
export interface DocsLayoutProps extends BaseLayoutProps {
  tree: PageTree.Root;
  tabs?: LayoutTab[] | GetLayoutTabsOptions | false;
  aiChat?: AIChatOptions;
  sidebar?: SidebarProviderProps;
}
