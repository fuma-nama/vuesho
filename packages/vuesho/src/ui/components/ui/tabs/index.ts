import type { HTMLAttributes } from "vue";

export { TabsList } from "reka-ui";
export { default as Tabs } from "./Tabs.vue";
export { default as TabsTrigger } from "./TabsTrigger.vue";
export { default as TabsContent } from "./TabsContent.vue";

export interface TabsProps extends /* @vue-ignore */ HTMLAttributes {
  /** Tab groups with the same id share their selected value. */
  groupId?: string;

  /** Remembers the selected value in `localStorage`, under `groupId`. */
  persist?: boolean;

  /** When true, selecting a tab sets the URL hash to the tab's id. */
  updateAnchor?: boolean;

  defaultValue?: string;

  /** The selected tab, for a controlled group. It emits `update:value`. */
  value?: string;
}
