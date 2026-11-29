// The components of the titles in the table of contents of a page, which a test gives as `tocComponents` of the
// page's module.
import { defineComponent, h } from "vue";

export default {
  Badge: defineComponent({
    props: { color: String },
    setup:
      (props, { slots }) =>
      () =>
        h("span", { class: `badge-${props.color}` }, slots.default?.()),
  }),
};
