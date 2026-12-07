import { packageBuild, REACT_SHIM, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  internal: "src/blocks.ts",
  file: "src/file-url.ts",
};
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  alias: { react: REACT_SHIM },
});
