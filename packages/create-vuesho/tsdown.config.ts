import { packageBuild } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  bin: "src/bin.ts",
};

export default packageBuild({
  entries,
  platform: "node",
  dts: { entry: ["src/index.ts"] },
  exports: { exclude: ["bin"], bin: { "create-vuesho": "./src/bin.ts" } },
});
