import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  platform: "node",
});
