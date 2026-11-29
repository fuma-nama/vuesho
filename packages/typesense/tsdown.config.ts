import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = { "./theme": "./src/theme.ts" };

// The plugin runs in the build of a site. `typesense` is a peer: the build writes the collection with its client, and the
// dialog searches with it in the browser.
export default packageBuild({
  entries,
  sources,
  platform: "node",
});
