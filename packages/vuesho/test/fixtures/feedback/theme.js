import { defineAsyncComponent } from "vue";

/** The theme of the plugin puts its form after the content of every page that has `feedback` in its page data. */
export default {
  slots: { "page-bottom": defineAsyncComponent(() => import("./Feedback.vue")) },
};
