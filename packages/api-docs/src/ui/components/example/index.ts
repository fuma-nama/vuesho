import type { CodeBlockProps } from "vuesho/ui/components/codeblock";

export { default as ExampleActions } from "./ExampleActions.vue";
export { default as ExampleHeader } from "./ExampleHeader.vue";
export { default as ExampleSelect } from "./ExampleSelect.vue";
export { selectCodeUsage, useCodeUsageId } from "./code-usage";

/** Styles the title bar of a code block like `<ExampleHeader />`. */
export const titleBarClassName =
  "[&>div:has(>figcaption)]:h-10 [&_figcaption]:text-[0.8125rem] [&_figcaption]:font-medium [&_figcaption]:text-fd-foreground";

/** An example card: a code block with its controls in its title bar, which shrinks with its column. */
export const exampleCodeBlock = {
  // Selects in the title reach into its padding.
  class: `grid min-h-0 grid-rows-[auto_minmax(0,1fr)] [&_figcaption]:overflow-visible ${titleBarClassName}`,
} satisfies CodeBlockProps;

/** A code block under another one in its example card, whose title is a caption. */
export const captionCodeBlock = {
  class:
    "grid min-h-0 grid-rows-[auto_minmax(0,1fr)] rounded-none border-x-0 border-b-0 [&_figcaption]:text-xs [&_figcaption]:font-medium",
} satisfies CodeBlockProps;

/** A code block that fills its example card, under an `<ExampleHeader />` with its copy button. */
export const cardCodeBlock = {
  class: "flex min-h-0 flex-col rounded-none border-0 bg-transparent shadow-none",
  viewportProps: { class: "min-h-0" },
  allowCopy: false,
} satisfies CodeBlockProps;

export const exampleCardClassName =
  "flex min-h-0 flex-col overflow-hidden rounded-xl border bg-fd-card";
