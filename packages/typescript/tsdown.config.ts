import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts", vue: "src/vue.ts" };

export default packageBuild({
  entries,
  platform: "node",
});
