import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./theme": "./src/theme/index.ts",
  "./ui": "./src/ui/index.ts",
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  platform: "node",
});
