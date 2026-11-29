import { packageBuild, uiModules } from "../../scripts/package.ts";

// `github` is an entry of its own, as in `@fumapress/feedback`.
export const entries = { index: "src/index.ts", github: "src/github.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  "./theme/text": "./src/theme/text.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  classes: ["{ui,theme}/**/*"],
});
