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
