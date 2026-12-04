import type { AppShape, Plugin } from "vuesho/config";

/** Adds the classes of the flux layout, which a theme uses from `@vuesho/flux/layout`, to the site's stylesheet. */
export function fluxPlugin<C extends AppShape = AppShape>(): Plugin<C> {
  return {
    name: "flux",
    stylesheet: "@vuesho/flux/css/flux.css",
  };
}
