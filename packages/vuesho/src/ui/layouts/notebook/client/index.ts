import type { ButtonHTMLAttributes, Component, HTMLAttributes, VNode, VNodeChild } from "vue";
import type { BaseParts, BaseSlots } from "../../shared";
import type { SidebarProps } from "../slots/sidebar";

export { useNotebookLayout } from "./context";
export { default as LayoutBody } from "./LayoutBody.vue";

/** The slots of the layout. The page is the default slot, and each other slot replaces a part. */
export interface DocsSlots extends BaseSlots {
  default?: () => VNodeChild;
  /**
   * The element around the layout. It receives `containerProps`, and the content as `children`, which
   * `<component :is="children" />` renders.
   */
  container?: (props: HTMLAttributes & { children: VNode }) => VNodeChild;
  header?: (props: HTMLAttributes) => VNodeChild;
  sidebar?: (props: SidebarProps) => VNodeChild;
  /** The button that opens the sidebar. It receives its icon as `children`. */
  "sidebar-trigger"?: (props: ButtonHTMLAttributes & { children?: VNode }) => VNodeChild;
  /** The button that collapses the sidebar. It receives its icon as `children`. */
  "sidebar-collapse-trigger"?: (props: ButtonHTMLAttributes & { children?: VNode }) => VNodeChild;
}

/** The parts of the layout. Each renders its slot, or the part of Fumadocs UI. */
export interface DocsParts extends BaseParts {
  container: Component;
  header: Component;
  sidebar: {
    root: Component;
    trigger: Component;
    collapseTrigger: Component;
  };
}
