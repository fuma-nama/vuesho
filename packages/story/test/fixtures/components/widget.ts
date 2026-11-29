import { defineComponent, h } from "vue";

export const Widget = defineComponent({
  props: { title: { type: String, required: true }, open: Boolean },
  setup: (props) => () => h("div", props.title),
});

export const notAComponent = "text";
