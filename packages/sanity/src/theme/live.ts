import type { PluginTheme } from "vuesho/client";
import type { SanityPluginTypes } from "@vuesho/sanity";
import theme from "./index";
import SanityLive from "./SanityLive";

/**
 * The theme that `sanityPlugin()` brings to a site with `preview` or `live`: the body of `./index.ts`, with the component
 * that follows the changes of the documents on every page, which loads the code of the streams only for a page that
 * follows one.
 */
export default {
  ...theme,
  slots: { "layout-bottom": SanityLive },
} satisfies PluginTheme<SanityPluginTypes>;
