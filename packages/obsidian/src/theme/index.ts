import type { PluginTheme } from "vuesho/client";
import type { ObsidianPluginTypes } from "@vuesho/obsidian";

/**
 * The theme that `obsidianPlugin()` brings. The body of a note is `ObsidianBody`, and only the pages that have one load
 * it.
 */
export default {
  bodies: { obsidian: () => import("./ObsidianBody.vue") },
} satisfies PluginTheme<ObsidianPluginTypes>;
