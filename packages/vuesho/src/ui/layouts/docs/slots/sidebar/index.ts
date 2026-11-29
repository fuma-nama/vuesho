import type { HTMLAttributes } from "vue";
import type * as Base from "../../../../components/sidebar/base";
import type { SidebarPageTreeComponents } from "../../../../components/sidebar/page-tree";

export { useSidebar } from "../../../../components/sidebar/base";
export { default as SidebarProvider } from "./SidebarProvider.vue";
export { default as Sidebar } from "./Sidebar.vue";
export { default as SidebarTrigger } from "./SidebarTrigger.vue";

/** Takes the attributes of an `<aside>`. `banner` and `footer` are slots. */
export interface SidebarProps extends /* @vue-ignore */ HTMLAttributes {
  components?: Partial<SidebarPageTreeComponents>;

  /**
   * Lets the reader collapse the sidebar on desktop.
   *
   * @defaultValue true
   */
  collapsible?: boolean;
}

export type SidebarProviderProps = Base.SidebarProviderProps;
