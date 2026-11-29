import type { HTMLAttributes } from "vue";
import type { BreadcrumbOptions } from "../../../../../breadcrumb";

export { default as Breadcrumb } from "./Breadcrumb.vue";

/** The other attributes reach the `<div>`. */
export interface BreadcrumbProps extends /* @vue-ignore */ HTMLAttributes, BreadcrumbOptions {
  class?: HTMLAttributes["class"];
}
