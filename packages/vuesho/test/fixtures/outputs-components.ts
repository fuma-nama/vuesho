import { defineComponent, h, onServerPrefetch, type PropType } from "vue";
import type { MarkdownContext } from "../../src/markdown/outputs-server";

// The components module of the tests of a page's outputs: those of the other tests of pages, a list that renders its slot
// once for each item, with the item as a slot prop, a box that the server renders only once its data arrives, a flag
// whose Markdown is the props it receives, and a component whose `markdown` isn't a function.

export * from "@vuesho/testing/page-components";

export const List = defineComponent({
  name: "List",
  props: { items: { type: Array as PropType<unknown[]>, required: true } },
  setup:
    (props, { slots }) =>
    () =>
      h(
        "div",
        { "data-c": "List" },
        props.items.map((item) => slots.default?.({ item })),
      ),
});

/** Renders its slot once its data arrives after `delay` milliseconds on the server, and at once in the browser. */
export const Deferred = defineComponent({
  name: "Deferred",
  props: { delay: { type: Number, default: 0 } },
  setup(props, { slots }) {
    onServerPrefetch(() => new Promise((resolve) => setTimeout(resolve, props.delay)));
    return () => h("div", { "data-c": "Deferred" }, slots.default?.());
  },
});

/** Writes the props it receives, as its Markdown. */
export const Flag = defineComponent({
  name: "Flag",
  props: { open: Boolean, label: String },
  markdown: ({ props }: MarkdownContext<{ open?: boolean; label?: string }>) =>
    `open=${props.open} label=${JSON.stringify(props.label)}`,
  setup:
    (props, { slots }) =>
    () =>
      h("div", [String(props.open), slots.default?.()]),
});

/** Has a `markdown` option that isn't a function. */
export const Valued = defineComponent({
  name: "Valued",
  markdown: "Text." as never,
  setup: () => () => h("div"),
});
