import { defineAsyncComponent } from "vue";
import type { PluginTheme } from "vuesho/client";

/** The theme of `algoliaPlugin()`. */
export default {
  slots: {
    "search-dialog": defineAsyncComponent(() => import("./AlgoliaDialog.vue")),
  },
} satisfies PluginTheme;
