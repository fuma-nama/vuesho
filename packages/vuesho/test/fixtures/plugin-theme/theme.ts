// The theme of a plugin package, which imports only `vue` and `vuesho/client`. Its program has no layout, so
// `ThemeSlots` has only the slots of the root (`test/site/types.test.ts`).
import { defineComponent, h } from "vue";
import type { PluginTheme, Theme } from "vuesho/client";

const Feedback = defineComponent(() => () => h("form"));
const Title = defineComponent(() => () => h("a"));

export default {
  slots: {
    "page-bottom": Feedback,
    "page-content": [Feedback],
    "nav-title": Title,
    "toc-dropdown": Title,
    "layout-top": [Feedback, Feedback],
  },
} satisfies PluginTheme;

export const typo = {
  // @ts-expect-error a slot no layout has
  slots: { "page-botom": Feedback },
} satisfies PluginTheme;

export const many = {
  // @ts-expect-error a slot that replaces a part renders one component
  slots: { "nav-title": [Title, Title] },
} satisfies PluginTheme;

// The theme of a site has the slots of the layouts it imports, and this program imports none.
export const ofSite = {
  // @ts-expect-error a slot of a layout the program doesn't import
  slots: { "page-bottom": Feedback },
} satisfies Theme;
