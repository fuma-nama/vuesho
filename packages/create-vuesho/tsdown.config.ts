import { packageBuild } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  bin: "src/bin.ts",
};

// The command and `create()`. The build bundles only what a site never meets:
// `@clack/prompts`, with which the command asks its questions. No site or other package of Vuesho has it, and
// `npm create` then downloads one package less. The versions that a new site lists come from `create-vuesho-versions`
// (`src/versions.ts`), and `turbo.json` rebuilds the command when they change.
export default packageBuild({
  entries,
  platform: "node",
  dts: { entry: ["src/index.ts"] },
  exports: { exclude: ["bin"], bin: { "create-vuesho": "./src/bin.ts" } },
});
