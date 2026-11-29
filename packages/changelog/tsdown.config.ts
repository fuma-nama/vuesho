import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  tegami: "src/tegami.ts",
};
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  // The data types, which the server and the UI share, and which a copy of the UI made by `vuesho add` imports by name.
  "./types": "./src/types.ts",
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  classes: ["{ui,theme}/**/*"],
});
