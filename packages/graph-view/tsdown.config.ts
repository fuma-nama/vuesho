import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./client": "./src/client/index.ts",
  "./theme": "./src/theme/index.ts",
  "./css/*": "./src/css/*",
};

// It bundles nothing: the UI imports `force-graph` and `d3-force`, its dependencies, in the browser, and the plugin reads
// Markdown with the `markdown-it` that `vuesho` has.
export default packageBuild({
  entries,
  sources,
  classes: ["{ui,client}/**/*"],
});
