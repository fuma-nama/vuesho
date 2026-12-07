import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts", theme: "src/theme/index.ts" };

export default packageBuild({
  entries,
  platform: "node",
});
