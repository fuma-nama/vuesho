import type { HTMLAttributes } from "vue";
import type { TabsProps as UnstyledTabsProps } from "../ui/tabs";

export { default as Tabs } from "./Tabs.vue";
export { default as TabsList } from "./TabsList.vue";
export { default as TabsTrigger } from "./TabsTrigger.vue";
export { default as Tab } from "./Tab.vue";
export { default as TabsContent } from "./TabsContent.vue";

export interface TabsProps extends Omit<UnstyledTabsProps, "value"> {
  class?: HTMLAttributes["class"];

  /**
   * Uses the simple mode with these items, instead of the advanced usage documented at
   * https://radix-ui.com/primitives/docs/components/tabs.
   */
  items?: string[];

  /**
   * Shortcut for `defaultValue` when `items` is provided.
   *
   * @defaultValue 0
   */
  defaultIndex?: number;

  /** An additional label in the tab list when `items` is provided. The slot `label` takes other content. */
  label?: string;
}

export interface TabProps extends /* @vue-ignore */ HTMLAttributes {
  /** The value of the tab. Without it, the value comes from the tab's index. */
  value?: string;
}
