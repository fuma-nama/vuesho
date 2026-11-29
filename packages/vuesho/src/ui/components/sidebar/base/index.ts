import type { ComponentPublicInstance } from "vue";

export { default as SidebarProvider } from "./SidebarProvider.vue";
export { default as SidebarContent } from "./SidebarContent.vue";
export { default as SidebarDrawerOverlay } from "./SidebarDrawerOverlay.vue";
export { default as SidebarDrawerContent } from "./SidebarDrawerContent.vue";
export { default as SidebarViewport } from "./SidebarViewport.vue";
export { default as SidebarSeparator } from "./SidebarSeparator.vue";
export { default as SidebarItem } from "./SidebarItem.vue";
export { default as SidebarFolder } from "./SidebarFolder.vue";
export { default as SidebarFolderTrigger } from "./SidebarFolderTrigger.vue";
export { default as SidebarFolderLink } from "./SidebarFolderLink.vue";
export { default as SidebarFolderContent } from "./SidebarFolderContent.vue";
export { default as SidebarTrigger } from "./SidebarTrigger.vue";
export { default as SidebarCollapseTrigger } from "./SidebarCollapseTrigger.vue";
export { useSidebar, useFolder, useFolderDepth, useAutoScroll } from "./context";

export interface SidebarProviderProps {
  /**
   * Opens the folders whose level is lower than or equal to this one by default. Levels start from 1.
   *
   * @defaultValue 0
   */
  defaultOpenLevel?: number;

  /** Prefetches the links. Without a value, the links keep their default. */
  prefetch?: boolean;

  /**
   * Lets the reader collapse the sidebar on desktop.
   *
   * @defaultValue true
   */
  collapsible?: boolean;
}

/** The slot props of `SidebarContent`. */
export interface SidebarContentState {
  /** Bind it to the element of the sidebar with `:ref="ref"`. */
  ref: (element: Element | ComponentPublicInstance | null) => void;
  collapsed: boolean;
  hovered: boolean;
  /** Listeners for the element, named so that `v-bind` adds them. */
  onPointerenter: (event: PointerEvent) => void;
  onPointerleave: (event: PointerEvent) => void;
}
