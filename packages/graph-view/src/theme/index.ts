import type { InjectionKey } from "vue";
import type { PluginTheme } from "vuesho/client";

/** What the theme of `graphViewPlugin()` provides, so `SiteGraph` knows that the site serves the graph. */
export const GraphViewKey: InjectionKey<boolean> = Symbol.for("vuesho:graph-view");

/** The theme of `graphViewPlugin()`. */
export default {
  // `SiteGraph` checks for it on the server, which renders every page the build generates.
  enhanceApp({ app }) {
    if (import.meta.env.SSR) app.provide(GraphViewKey, true);
  },
} satisfies PluginTheme;
