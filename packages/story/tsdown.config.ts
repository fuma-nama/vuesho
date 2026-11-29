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

// `@ungap/structured-clone`, which serializes the controls of a story since a tree of a recursive type has cycles, is a
// dependency, as `Story` reads them in the page.
export default packageBuild({
  entries,
  sources,
  classes: ["{ui,client}/**/*"],
});
