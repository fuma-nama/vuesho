import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./client": "./src/client/index.ts",
  "./theme": "./src/theme/index.ts",
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
});
