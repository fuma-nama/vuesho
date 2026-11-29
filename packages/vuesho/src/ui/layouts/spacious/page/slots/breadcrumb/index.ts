import type { HTMLAttributes } from "vue";
import type { BreadcrumbOptions } from "../../../../../breadcrumb";

export { default as Breadcrumb } from "./Breadcrumb.vue";
export { useBreadcrumbItems } from "./utils";

/** The other attributes reach the `<nav>`. */
export interface BreadcrumbProps extends BreadcrumbOptions, /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes["class"];
}
