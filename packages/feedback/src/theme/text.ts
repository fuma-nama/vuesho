import type { PluginTheme } from "vuesho/client";
import theme from "./index";
import FeedbackTextSlot from "./FeedbackTextSlot.vue";

/**
 * The theme of the plugin with text feedback, which also wraps the content of each page. It is a module of its own, so
 * the pages of a site without text feedback load no `@floating-ui/vue`.
 */
export default {
  slots: {
    ...theme.slots,
    // The content of a page renders inside it. Vue renders a lazy component only once its code loads, which would hold
    // the content of the first page with text feedback that the browser navigates to, so it isn't lazy.
    "page-content": FeedbackTextSlot,
  },
} satisfies PluginTheme;
