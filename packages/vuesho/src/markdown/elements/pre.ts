import { defineComponent, h } from "vue";
import { CodeBlock, Pre } from "../../ui/components/codeblock";

/** The `pre` of a Markdown code block in the code block frame, as `pre` of `mdx.tsx` of Fumadocs UI. */
export default defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h(CodeBlock, attrs, () => h(Pre, null, slots.default));
  },
});
