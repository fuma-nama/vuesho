import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  "./ui": "./src/ui/index.ts",
  "./css/*": "./src/css/*",
};

// It bundles nothing: `github-slugger` and `markdown-it`, which `vuesho` has too, `hast-util-from-parse5` and `parse5`,
// which `@vuesho/local-html` has too, `@fumari/image-size` and `@vuesho/local-content` are dependencies.
export default packageBuild({
  entries,
  sources,
  platform: "node",
  classes: ["ui/**/*"],
});
