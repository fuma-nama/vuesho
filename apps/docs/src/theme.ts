import { baseTheme, defineTheme } from "vuesho/theme";
import type app from "../vuesho.config";
import Layout from "./Layout.vue";

export default defineTheme<typeof app>({
  extends: baseTheme,
  layouts: {
    default: Layout,
    home: () => import("vuesho/layouts/home"),
  },
  bodies: {
    // The template of the Open Graph images, in place of the one of `ogImagePlugin()`.
    "og-image": () => import("./OGImage.vue"),
  },
});
