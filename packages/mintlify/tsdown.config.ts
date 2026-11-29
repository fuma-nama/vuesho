import { fileURLToPath } from "node:url";
import { packageBuild } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  openapi: "src/openapi.ts",
  asyncapi: "src/asyncapi.ts",
  bin: "src/bin.ts",
};
export const sources = { "./theme": "./src/theme/index.ts" };

// The build bundles only what a site never meets: the parser of MDX of the command, with `magic-string`. The command
// runs once, outside the site, and no type or object of theirs leaves it.
// Of the 75 packages they need, a site has 21, small utilities without state like `devlop` and `vfile-message`. It has
// `magic-string` only at 0.30, the major that Vue pins, so a dependency at the newest major, 1, would add a second
// copy rather than share one, as with `entities` in `vuesho`. `vuesho` bundles the core of micromark too, so a
// dependency here would add a copy beside that one rather than share it. Bundled, the 50 packages are a chunk of
// 0.60 MB, while as dependencies they would install the 54 that a site doesn't have, 2.43 MB.
export default packageBuild({
  entries,
  sources,
  platform: "node",
  // The parser imports the ECMAScript module of acorn, and `acorn-jsx` requires its CommonJS module, which would bundle
  // acorn twice (180 kB). Both take the first.
  alias: { acorn: fileURLToPath(import.meta.resolve("acorn")) },
  dts: { entry: ["src/index.ts", "src/openapi.ts", "src/asyncapi.ts"] },
  // The command is a binary, not an entry.
  exports: { exclude: ["bin"], bin: { "vuesho-mintlify": "./src/bin.ts" } },
});
