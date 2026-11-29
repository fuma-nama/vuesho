import { h, type FunctionalComponent } from "vue";
import type { Highlighter } from "vuesho/highlight";
import type { CodeBlockProps } from "../codeblock";
import type { Components } from "../../hast";
import Base from "./Base.vue";
import DefaultPre from "./DefaultPre.vue";
import DynamicCodeBlock from "./DynamicCodeBlock.vue";

export { DynamicCodeBlock };

export interface DynamicCodeblockProps {
  /** The highlighter, or a function that loads it when a language is first needed. */
  highlighter: Highlighter | (() => Highlighter | PromiseLike<Highlighter>);
  lang: string;
  code: string;
  /**
   * Extra props for the underlying `<CodeBlock />` component.
   *
   * Ignored if you defined your own `pre` component in `options.components`.
   */
  codeblock?: CodeBlockProps;
  /**
   * Show the plain lines while the language loads. Without it, the block is empty until then.
   *
   * @defaultValue true
   */
  wrapInSuspense?: boolean;
  options: { components?: Partial<Components> };
}

/**
 * Create a code block that highlights with your own highlighter.
 */
export function createDynamicCodeBlock({
  highlighter,
}: {
  highlighter: Highlighter;
}): FunctionalComponent<Omit<DynamicCodeblockProps, "highlighter" | "options">> {
  const Block: FunctionalComponent<Omit<DynamicCodeblockProps, "highlighter" | "options">> = (
    props,
    { slots },
  ) => h(Base, { highlighter, components: { pre: DefaultPre }, ...props }, slots);
  Block.props = ["lang", "code", "codeblock", "wrapInSuspense"];
  return Block;
}
