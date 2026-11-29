import { inject, type Component, type InjectionKey, type VNodeChild } from "vue";
import type { NotionAssetBlock, NotionBlockOfType, NotionBlockType } from "../blocks";
import type { TOCEntry } from "vuesho/client";

export type NotionCodeHighlighter = (
  code: string,
  language: NotionBlockOfType<"code">["code"]["language"],
) => VNodeChild;

/** Components that render the blocks of a type in place of the renderer's. */
export type NotionComponents = { [Type in NotionBlockType]?: Component };

export interface RenderContext {
  components: NotionComponents;
  getFileUrl: (block: NotionAssetBlock) => string | undefined;
  highlightCode: NotionCodeHighlighter | false | undefined;
  toc: TOCEntry[];
}

export const RenderKey: InjectionKey<RenderContext> = Symbol.for("fd-notion-renderer");

export function useRenderContext(): RenderContext {
  const context = inject(RenderKey);
  if (!context) throw new Error("A block of Notion renders outside of `NotionRenderer`.");
  return context;
}
