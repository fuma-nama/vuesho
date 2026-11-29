import type { HTMLAttributes } from "vue";

export { default as Files } from "./Files.vue";
export { default as File } from "./File.vue";
export { default as Folder } from "./Folder.vue";

export interface FileProps extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes["class"];
  name: string;
  /** The icon. The slot `icon` takes other content. */
  icon?: string;
}

export interface FolderProps extends /* @vue-ignore */ HTMLAttributes {
  name: string;

  disabled?: boolean;

  /**
   * Opens the folder by default.
   *
   * @defaultValue false
   */
  defaultOpen?: boolean;
}
