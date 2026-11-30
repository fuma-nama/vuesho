import type { PluginTheme } from "vuesho/client";
import type { OGImageProps } from "./types";

/** The theme of `ogImagePlugin()`. Only the server loads its image template, on the first image. */
const theme: PluginTheme<{ bodies: { "og-image": OGImageProps } }> = {
  bodies: { "og-image": () => import("./OGImage.vue") },
};

export default theme;
