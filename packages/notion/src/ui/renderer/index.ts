export { default as NotionRenderer } from "./NotionRenderer.vue";
export type { NotionCodeHighlighter, NotionComponents } from "./context";

/**
 * The props of a component of `components` of the renderer: the block, and the URL of its file. Its children are its
 * default slot, and `NotionRichText` renders rich text, like `renderRichText` of `@fumadocs/notion`.
 */
export interface NotionBlockComponentProps<
  B extends import("../blocks").NotionBlock = import("../blocks").NotionBlock,
> {
  block: B;
  fileUrl?: string;
}
