import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./ui": "./src/ui/index.ts",
  "./popups": "./src/popups/index.ts",
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  platform: "node",
});
