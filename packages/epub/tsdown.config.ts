import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };

export default packageBuild({
  entries,
  platform: "node",
});
