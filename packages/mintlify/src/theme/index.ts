import { h } from "vue";
import type { PluginTheme } from "vuesho/client";
import type { NotFoundProps } from "./data";
import Parts from "./Parts.vue";

/** The theme of `mintlifyPlugin()`: the banner above every page, the footer below it, and the page of `errors.404`. */
export default {
  slots: {
    "layout-top": () => h(Parts, { part: "banner" }),
    "layout-bottom": () => h(Parts, { part: "footer" }),
  },
  views: { "mintlify.404": () => import("./NotFound.vue") },
} satisfies PluginTheme<{ views: { "mintlify.404": NotFoundProps } }>;
