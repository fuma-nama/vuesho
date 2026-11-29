import { h, type Component, type FunctionalComponent } from "vue";
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock";
import {
  createDynamicCodeBlock,
  DynamicCodeBlock as BaseCodeBlock,
  type DynamicCodeblockProps,
} from "vuesho/ui/components/dynamic-codeblock.core";
import Markdown from "./Markdown.vue";
import PageHeading from "./PageHeading.vue";

export type CodeBlockProps = Omit<DynamicCodeblockProps, "highlighter" | "options">;

/** The components an API page renders its content with. */
export interface PageComponents {
  /** Renders Markdown text from the API specification. */
  Markdown: Component<{ md: string }>;
  /** Its slots `title`, `icon` and `actions` go in its title bar, like those of the code block of `vuesho`. */
  CodeBlock: Component<CodeBlockProps>;
  /** Its content is the default slot. */
  Heading: Component<{ id: string; depth: number }>;
}

/** Creates the Markdown, code block and heading components of API pages, which `components` replaces. */
export function createPageComponents({
  highlighter,
  components = {},
}: {
  highlighter?: DynamicCodeblockProps["highlighter"];
  /** Replaces the default components. */
  components?: Partial<PageComponents>;
}): PageComponents {
  const PageCodeBlock: Component<CodeBlockProps> =
    components.CodeBlock ?? defaultCodeBlock(highlighter);

  let PageMarkdown = components.Markdown;
  if (!PageMarkdown) {
    const codeBlock = PageCodeBlock;
    const DefaultMarkdown: FunctionalComponent<{ md: string }> = (props) =>
      h(Markdown, { md: props.md, codeBlock });
    DefaultMarkdown.props = ["md"];
    PageMarkdown = DefaultMarkdown;
  }

  return {
    CodeBlock: PageCodeBlock,
    Markdown: PageMarkdown,
    Heading: components.Heading ?? PageHeading,
  };
}

/**
 * The code block of `vuesho` with the highlighter: its default one without it, and for a function that loads it, the
 * block that loads it when a language is first needed, as the source's `resolveHighlighter()` wraps a factory of Shiki.
 */
function defaultCodeBlock(highlighter: DynamicCodeblockProps["highlighter"] | undefined) {
  if (!highlighter) return DynamicCodeBlock;
  if (typeof highlighter !== "function") return createDynamicCodeBlock({ highlighter });
  const LoadingCodeBlock: FunctionalComponent<CodeBlockProps> = (props, { slots }) =>
    h(BaseCodeBlock, { ...props, highlighter, options: {} }, slots);
  LoadingCodeBlock.props = ["lang", "code", "codeblock", "wrapInSuspense"];
  return LoadingCodeBlock;
}
