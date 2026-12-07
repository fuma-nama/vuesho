import type { PluginTheme } from "vuesho/client";
import type { LinearPluginTypes } from "@vuesho/linear";

/** The theme that `linearPlugin()` brings. Only the pages with a Linear body load `LinearBody`. */
export default {
  bodies: { linear: () => import("./LinearBody.vue") },
} satisfies PluginTheme<LinearPluginTypes>;
