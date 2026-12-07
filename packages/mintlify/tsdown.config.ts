import { fileURLToPath } from "node:url";
import { packageBuild } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  openapi: "src/openapi.ts",
  asyncapi: "src/asyncapi.ts",
  bin: "src/bin.ts",
};
export const sources = { "./theme": "./src/theme/index.ts" };

// The parser of MDX of the command is bundled with `magic-string`: a site never meets them, and as dependencies they
// would install 54 packages (2.43 MB) that a site doesn't have, with a second `magic-string` beside the 0.30 that Vue
// pins.
export default packageBuild({
  entries,
  sources,
  platform: "node",
  // The parser imports the ECMAScript module of acorn, and `acorn-jsx` requires its CommonJS module, which would bundle
  // acorn twice (180 kB). Both take the first.
  alias: { acorn: fileURLToPath(import.meta.resolve("acorn")) },
  dts: { entry: ["src/index.ts", "src/openapi.ts", "src/asyncapi.ts"] },
  exports: { exclude: ["bin"], bin: { "vuesho-mintlify": "./src/bin.ts" } },
});
