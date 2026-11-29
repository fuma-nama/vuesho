import type { PluginTheme } from "vuesho/client";
import type { NotionPluginTypes } from "@vuesho/notion";

export { default as NotionBody } from "./NotionBody.vue";

/**
 * The theme that `notionPlugin()` brings. Only the pages with a Notion body load `NotionBody`.
 */
export default {
  bodies: { notion: () => import("./NotionBody.vue") },
} satisfies PluginTheme<NotionPluginTypes>;
