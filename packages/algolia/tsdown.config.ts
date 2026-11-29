import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

// The plugin runs in the build of a site. It bundles `sync()` of Fumadocs, which fills the index, so a site doesn't
// install Fumadocs. `algoliasearch` is a peer: the dialog of `./ui` takes its client, and the
// site's copy is the one both use.
export default packageBuild({
  entries,
  sources,
  classes: ["ui/**/*"],
  platform: "node",
});
