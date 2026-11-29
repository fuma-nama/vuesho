import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };

// It bundles nothing: `picomatch`, which Vite installs, and `yaml`, which `vuesho` has too, are dependencies.
export default packageBuild({
  entries,
  platform: "node",
});
