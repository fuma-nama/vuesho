import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

// The plugin runs in the build of a site. It bundles the `sync()` of Fumadocs, which fills the datasource, so a site
// doesn't install Fumadocs. The client, `@orama/core`, is a peer, which the plugin and the dialog of
// `./ui` take from the site.
export default packageBuild({ entries, sources, classes: ["ui/**/*"] });
