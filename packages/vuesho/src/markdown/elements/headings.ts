import { defineComponent, h } from "vue";
import { Heading } from "../../ui/components/heading";

/**
 * A Markdown heading with an anchor link, as `heading()` of `mdx.tsx` of Fumadocs UI. The UI port leaves that module
 * out, since `core:markdown` names the Markdown elements.
 */
const createHeading = (as: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => h(Heading, { as, ...attrs }, slots.default);
    },
  });

export const h1 = /* @__PURE__ */ createHeading("h1");
export const h2 = /* @__PURE__ */ createHeading("h2");
export const h3 = /* @__PURE__ */ createHeading("h3");
export const h4 = /* @__PURE__ */ createHeading("h4");
export const h5 = /* @__PURE__ */ createHeading("h5");
export const h6 = /* @__PURE__ */ createHeading("h6");
