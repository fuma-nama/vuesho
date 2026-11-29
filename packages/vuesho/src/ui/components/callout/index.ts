import type { HTMLAttributes } from "vue";

export { default as Callout } from "./Callout.vue";
export { default as CalloutContainer } from "./CalloutContainer.vue";
export { default as CalloutTitle } from "./CalloutTitle.vue";
export { default as CalloutDescription } from "./CalloutDescription.vue";

export type CalloutType = "info" | "warn" | "error" | "success" | "warning" | "idea";

export interface CalloutContainerProps extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes["class"];

  /**
   * @defaultValue info
   */
  type?: CalloutType;

  /** A custom icon in place of the one of the type. The slot `icon` takes other content. */
  icon?: string;
}
