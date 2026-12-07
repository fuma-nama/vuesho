import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  "type-tree": "src/type-tree/index.ts",
};
export const sources = {
  "./client": "./src/client/index.ts",
  ...uiModules(import.meta.dirname, ["client/frame", "provider"]),
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
});
