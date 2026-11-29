import type { Component, HTMLAttributes, VNode, VNodeChild } from "vue";
import type { BaseLayoutProps, BaseParts, BaseSlots, NavOptions } from "../shared";

export { default as HomeLayout } from "./HomeLayout.vue";
export { useHomeLayout } from "./context";

/** The other attributes reach the container, a `<main>` by default. */
export interface HomeLayoutProps extends BaseLayoutProps, /* @vue-ignore */ HTMLAttributes {
  nav?: Nav;
}

interface Nav extends NavOptions {
  /** Opens the mobile menu when the pointer hovers the trigger. */
  enableHoverToOpen?: boolean;
}

/** The slots of the layout. The page is the default slot, and each other slot replaces a part. */
export interface HomeSlots extends BaseSlots {
  default?: () => VNodeChild;
  header?: (props: HTMLAttributes) => VNodeChild;
  /**
   * The `<main>` around the layout. It receives the other attributes of the layout, and the content as `children`,
   * which `<component :is="children" />` renders.
   */
  container?: (props: HTMLAttributes & { children: VNode }) => VNodeChild;
}

/** The parts of the layout. Each renders its slot, or the part of Fumadocs UI. */
export interface HomeParts extends BaseParts {
  header: Component;
  container: Component;
}
