import type { PluginTheme } from "vuesho/client";
import type { OGImageProps } from "./types";

/** The theme of `ogImagePlugin()`. Only the server loads its image template, on the first image. */
export default {
  bodies: { "og-image": () => import("./OGImage.vue") },
} satisfies PluginTheme<{ bodies: { "og-image": OGImageProps } }>;
