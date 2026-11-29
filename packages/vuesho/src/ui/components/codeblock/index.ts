import type { HTMLAttributes } from "vue";

export { default as Pre } from "./Pre.vue";
export { default as CodeBlock } from "./CodeBlock.vue";
export { default as CodeBlockTabs } from "./CodeBlockTabs.vue";
export { default as CodeBlockTabsList } from "./CodeBlockTabsList.vue";
export { default as CodeBlockTabsTrigger } from "./CodeBlockTabsTrigger.vue";
export { default as CodeBlockTab } from "./CodeBlockTab.vue";

/**
 * `title` and `icon` also have slots of the same name, for content other than text. The slot `actions` replaces the
 * wrapper of the copy button: it receives its `class` and the copy button as `children`.
 *
 * The attribute `data-line-numbers` shows line numbers, and `data-line-numbers-start` sets the first number, 1 by
 * default.
 */
export interface CodeBlockProps extends /* @vue-ignore */ Omit<HTMLAttributes, "title"> {
  class?: HTMLAttributes["class"];

  title?: string;

  /** The icon of the code block, as an HTML string. */
  icon?: string;

  /**
   * Shows a button that copies the code.
   *
   * @defaultValue true
   */
  allowCopy?: boolean | "true" | "false";

  /**
   * Keeps the background color that Shiki generated.
   *
   * @defaultValue false
   */
  keepBackground?: boolean;

  viewportProps?: HTMLAttributes;
}
