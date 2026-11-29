import { defineAsyncComponent } from "vue";
import type { PluginTheme } from "vuesho/client";

/** The theme of `oramaCloudPlugin()`. */
export default {
  slots: {
    "search-dialog": defineAsyncComponent(() => import("./OramaCloudDialog.vue")),
  },
} satisfies PluginTheme;
