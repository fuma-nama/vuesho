import type { ButtonHTMLAttributes, Component, HTMLAttributes, VNode, VNodeChild } from "vue";
import type * as PageTree from "vuesho/page-tree";
import type {
  BaseLayoutProps,
  BaseParts,
  BaseSlots,
  GetLayoutTabsOptions,
  LayoutTab,
} from "vuesho/ui/layouts/shared";
import type { SidebarProps, SidebarProviderProps } from "./slots/sidebar";
import type { TabDropdownProps } from "./slots/tab-dropdown";

export { useFluxLayout } from "./context";
export { default as DocsLayout } from "./DocsLayout.vue";
export { default as NavigationPanel } from "./NavigationPanel.vue";
export { default as NavigationPanelOverlay } from "./NavigationPanelOverlay.vue";

/** The slots of the layout. The page is the default slot, and each other slot replaces a part. */
export interface DocsSlots extends BaseSlots {
  default?: () => VNodeChild;
  /**
   * The element around the layout. It receives `containerProps`, and the content as `children`, which
   * `<component :is="children" />` renders.
   */
  container?: (props: HTMLAttributes & { children: VNode }) => VNodeChild;
  /** The menu of the tabs in the navigation panel. */
  "tab-dropdown"?: (props: TabDropdownProps) => VNodeChild;
  /** The sidebar. It receives `sidebar.banner` and `sidebar.footer` of the layout as `banner` and `footer`. */
  sidebar?: (props: SidebarProps & { banner?: VNode; footer?: VNode }) => VNodeChild;
  "sidebar-trigger"?: (props: ButtonHTMLAttributes) => VNodeChild;
  /** Replaces the navigation panel, with its parts as slot props. */
  renderNavigationPanel?: (props: NavigationPanelProps) => VNodeChild;
}

/** The parts of the layout. Each renders its slot, or the part of Fumadocs UI. */
export interface DocsParts extends BaseParts {
  container: Component;
  tabDropdown: Component;
  sidebar: {
    trigger: Component;
    root: Component;
  };
}

export interface DocsLayoutProps extends BaseLayoutProps {
  tree: PageTree.Root;
  sidebar?: SidebarOptions;
  tabs?: LayoutTab[] | GetLayoutTabsOptions | false;

  containerProps?: HTMLAttributes;
}

interface SidebarOptions extends SidebarProps, SidebarProviderProps {
  enabled?: boolean;
  banner?: string | Component;
  footer?: string | Component;
}

/** The slot props of `renderNavigationPanel`: the parts of the navigation panel, as components. */
export interface NavigationPanelProps {
  head: Component;
  tabDropdown: Component;
  tool: Component;
  link: Component;
}
