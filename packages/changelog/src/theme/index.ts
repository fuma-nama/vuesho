import type { PluginTheme } from "vuesho/client";
import type { ChangelogViews } from "../types";

/**
 * The theme of `changelogPlugin()`: the page of the changelog, in the home layout, with the content of each entry.
 */
export default {
  views: { "changelog.index": () => import("./ChangelogIndex.vue") },
} satisfies PluginTheme<{ views: ChangelogViews }>;
