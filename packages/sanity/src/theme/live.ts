import type { PluginTheme } from "vuesho/client";
import type { SanityPluginTypes } from "@vuesho/sanity";
import theme from "./index";
import SanityLive from "./SanityLive";

/** The theme that `sanityPlugin()` brings to a site with `preview` or `live`. */
export default {
  ...theme,
  slots: { "layout-bottom": SanityLive },
} satisfies PluginTheme<SanityPluginTypes>;
