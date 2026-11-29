import { packageBuild, REACT_SHIM } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts", theme: "src/theme.ts" };

// The plugin runs in the build of a site, and its theme in the app. Each bundles what it uses of Fumadocs, so a site
// doesn't install it: the plugin `sync()`, which fills the index, and the theme the client that searches it, whose
// module imports React for the hook around the client, which the shim stands in for. `meilisearch` is a peer: the
// build writes the index with its client, and the dialog searches with it in the browser.
export default packageBuild({ entries, alias: { react: REACT_SHIM } });
