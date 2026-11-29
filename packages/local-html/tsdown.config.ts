import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts", theme: "src/theme/index.ts" };

// It bundles nothing. `hast-util-from-html` parses HTML as the browser does, with `parse5`, and `github-slugger`, which
// `vuesho` has too, is a dependency. The theme runs in the app, and imports only `vue` and `vuesho`.
export default packageBuild({
  entries,
  platform: "node",
});
