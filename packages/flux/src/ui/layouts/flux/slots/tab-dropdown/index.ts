import type { ButtonHTMLAttributes, HTMLAttributes } from "vue";
import type { LayoutTab } from "vuesho/ui/layouts/shared";

export { default as TabDropdown } from "./TabDropdown.vue";

/** Takes the attributes of a `<button>`. The slot `placeholder` shows when no tab is active. */
export interface TabDropdownProps extends /* @vue-ignore */ ButtonHTMLAttributes {
  class?: HTMLAttributes["class"];
  tabs: LayoutTab[];
}
