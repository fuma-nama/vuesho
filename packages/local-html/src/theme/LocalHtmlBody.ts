import type { Root } from "hast";
import { defineComponent, h, type PropType } from "vue";
import { a, h1, h2, h3, h4, h5, h6, img, pre, table } from "vuesho/components";
import { toVNodes } from "vuesho/ui/hast";

/** An anchor without `href` stays a plain `<a>`, which the link component would make a link to `#`. */
const Anchor = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      attrs.href === undefined ? h("a", attrs, slots) : h(a, attrs, slots),
});

const components = { a: Anchor, img, pre, table, h1, h2, h3, h4, h5, h6 };

/**
 * Renders a page of a folder of HTML, with the Markdown element of `vuesho/components` for the tags that have one, like
 * `a`, `img` and `pre`.
 */
export default defineComponent({
  name: "LocalHtmlBody",
  props: { tree: { type: Object as PropType<Root>, required: true } },
  setup: (props) => () => toVNodes(props.tree, { components }),
});
