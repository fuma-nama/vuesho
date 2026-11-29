import type { AppShape, Plugin } from "vuesho/config";

/**
 * Adds the styles of the flux layout, which a theme uses from `@vuesho/flux/layout`. The layout's classes are compiled
 * into the site's stylesheet with those of the other layouts.
 */
export function fluxPlugin<C extends AppShape = AppShape>(): Plugin<C> {
  return {
    name: "flux",
    stylesheet: "@vuesho/flux/css/flux.css",
  };
}
