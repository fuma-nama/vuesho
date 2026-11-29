import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = { "./theme": "./src/theme.ts" };

// The plugin runs in the build and on the server of a site. It bundles `sync()` and `createMixedbreadSearchAPI()` of
// Fumadocs, which fill and search the store, so a site doesn't install Fumadocs. `@mixedbread/sdk` is a peer: the site
// gives it its keys, and the browser never loads it.
export default packageBuild({
  entries,
  sources,
  platform: "node",
});
