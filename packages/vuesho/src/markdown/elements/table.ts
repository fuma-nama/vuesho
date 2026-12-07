import { defineComponent, h } from "vue";

/** A Markdown table in a scrolling box, as `Table` of `mdx.tsx` of Fumadocs UI. */
export default defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () =>
      h("div", { class: "relative overflow-auto prose-no-margin my-6", tabindex: "0" }, [
        h("table", attrs, slots.default?.()),
      ]);
  },
});
