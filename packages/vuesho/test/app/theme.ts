// This module stands for `virtual:vuesho/theme` when tests run the app of `src/app/site-app.ts`. Its components print
// the page on screen.
import { defineComponent, h, type PropType } from "vue";
import { usePage, type Theme } from "vuesho/client";
import type { LoadedPage } from "../../src/app/load-page";

/** The layout of content pages and the component of views. Its `page` prop must be what `usePage()` gives. */
const View = defineComponent({
  props: { page: { type: Object as PropType<LoadedPage>, required: true } },
  setup(props) {
    const page = usePage();
    return () => {
      if (page.value !== props.page) throw new Error("`usePage()` is not the page on screen");
      return h("main", `${props.page.kind}:${props.page.pageData.title}`);
    };
  },
});

const NotFound = defineComponent({
  setup() {
    const page = usePage();
    return () => h("main", `${page.value.kind}:${page.value.pageData.title}`);
  },
});

const Wide = defineComponent({
  props: { page: { type: Object as PropType<LoadedPage>, required: true } },
  setup: (props) => () => h("main", `wide:${props.page.pageData.title}`),
});

const Bodied = defineComponent({
  props: { page: { type: Object as PropType<LoadedPage>, required: true } },
  setup: (props) => () =>
    h("main", props.page.kind === "content" ? h(props.page.Content) : "not content"),
});

/** Renders the content of other pages that a view shows. */
const Notes = defineComponent({
  props: { page: { type: Object as PropType<LoadedPage>, required: true } },
  setup: (props) => () => {
    const { page } = props;
    if (page.kind !== "view") throw new Error("Not a view");
    return h(
      "main",
      Object.entries(page.contentOf).map(([key, Content]) => h(Content, { key })),
    );
  },
});

const Echo = defineComponent({
  props: { text: { type: String, required: true }, date: String },
  setup: (props) => () => h("p", `echo:${props.text}:${props.date}`),
});

export default {
  // A function that imports it, as the default theme gives it.
  NotFound: async () => ({ default: NotFound }),
  layouts: { default: View, wide: Wide, cards: View, bodied: Bodied },
  views: { post: View, notes: Notes },
  bodies: { echo: async () => ({ default: Echo }) },
} satisfies Theme;
