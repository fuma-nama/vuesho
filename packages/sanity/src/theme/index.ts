import type { PluginTheme } from "vuesho/client";
import type { SanityPluginTypes } from "@vuesho/sanity";

export { default as SanityBody } from "./SanityBody.vue";

/** The theme that `sanityPlugin()` brings to a site without `preview` or `live`. */
export default {
  bodies: { sanity: () => import("./SanityBody.vue") },
} satisfies PluginTheme<SanityPluginTypes>;
