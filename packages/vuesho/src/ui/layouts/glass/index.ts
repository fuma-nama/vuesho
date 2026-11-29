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
import type { SidebarDrawerProps, SidebarProps, SidebarProviderProps } from "./slots/sidebar";

export { default as DocsLayout, default as GlassLayout } from "./DocsLayout.vue";
export { useGlassLayout } from "./context";

/** The slots of the layout. The page is the default slot, and each other slot replaces a part. */
export interface DocsSlots extends BaseSlots {
  default?: () => VNodeChild;
  header?: (props: HTMLAttributes) => VNodeChild;
  sidebar?: (props: SidebarProps) => VNodeChild;
  /** The sidebar on small screens: a drawer that `drawerHandle` of `slots/sidebar` opens. */
  "sidebar-drawer"?: (props: SidebarDrawerProps) => VNodeChild;
}

/** The parts of the layout. Each renders its slot, or the part of Fumadocs UI. */
export interface DocsParts extends BaseParts {
  header: Component;
  sidebar: {
    main: Component;
    drawer: Component;
  };
}

export interface DocsLayoutProps extends BaseLayoutProps {
  tree: PageTree.Root;
  tabs?: LayoutTab[] | GetLayoutTabsOptions | false;
  aiChat?: AIChatOptions;
  sidebar?: SidebarProviderProps;
}

export type { DocsLayoutProps as GlassLayoutProps, DocsSlots as GlassSlots };
