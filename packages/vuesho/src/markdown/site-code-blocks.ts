import type { ShikiTransformer } from "@shikijs/types";
import { createHighlighter, type Highlighter } from "../highlight/highlighter";
import { createCache } from "../site/cache";
import { getRunningContext } from "../site/context";
import { getCodeBlockTransformers } from "./code";
import { getSiteHighlightOptions } from "./site";

export interface CodeBlocksHighlighter {
  highlighter: Highlighter;
  transformers: ShikiTransformer[];
}

const created = createCache<Promise<CodeBlocksHighlighter>>();

export function getSiteCodeBlocks(): Promise<CodeBlocksHighlighter> {
  const ctx = getRunningContext();
  return created(ctx ? [ctx] : [], async () => {
    const highlight = ctx ? await getSiteHighlightOptions(ctx) : {};
    const transformers = getCodeBlockTransformers(highlight);
    return { highlighter: createHighlighter(highlight, transformers), transformers };
  });
}
