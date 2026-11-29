import type { PluginTheme } from "vuesho/client";
import type { LocalHtmlPluginTypes } from "../source";

/**
 * The theme that `localHtmlPlugin()` brings. The body of a page is `LocalHtmlBody`, and only the pages that have one
 * load it.
 */
export default {
  bodies: { "local-html": () => import("./LocalHtmlBody") },
} satisfies PluginTheme<LocalHtmlPluginTypes>;
