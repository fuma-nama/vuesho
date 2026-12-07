import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  schema: "src/schema.ts",
};
export const sources = {
  "./theme": "./src/theme/index.ts",
  "./theme/live": "./src/theme/live.ts",
  ...uiModules(import.meta.dirname, []),
};

export default packageBuild({ entries, sources });
