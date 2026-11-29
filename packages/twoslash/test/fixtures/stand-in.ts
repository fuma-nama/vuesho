import { defineComponent, h, type PropType } from "vue";

// A `TwoslashPopups` that renders the HTML of each popup a code block gives it in a `<template>`, so the HTML of the
// page shows them.
export const TwoslashPopups = defineComponent({
  props: {
    id: { type: String, required: true },
    popups: { type: Array as PropType<string[]>, required: true },
  },
  setup: (props) => () =>
    h(
      "div",
      { "data-c": "TwoslashPopups", id: props.id },
      props.popups.map((popup) => h("template", { innerHTML: popup })),
    ),
});
