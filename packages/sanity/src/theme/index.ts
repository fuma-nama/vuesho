import type { PluginTheme } from "vuesho/client";
import type { SanityPluginTypes } from "@vuesho/sanity";

export { default as SanityBody } from "./SanityBody.vue";

/**
 * The body of the pages of Sanity, the theme that `sanityPlugin()` brings to a site without `preview` or `live`, which
 * `./live.ts` extends with the component that follows the changes of the documents. Only the pages with a Sanity body
 * load `SanityBody`.
 */
export default {
  bodies: { sanity: () => import("./SanityBody.vue") },
} satisfies PluginTheme<SanityPluginTypes>;
