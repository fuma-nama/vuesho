import { packageBuild, REACT_SHIM, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  internal: "src/blocks.ts",
  file: "src/file-url.ts",
};
export const sources = {
  "./theme": "./src/theme/index.ts",
  ...uiModules(import.meta.dirname, [""]),
  "./css/*": "./src/css/*",
};

// `internal` holds the types and the helpers of the blocks, which the server and the compiled renderer of `ui/` share.
// A copy of the UI that `vuesho add` makes imports them from the package too, since they bundle code of Fumadocs. `file`
// holds the URLs of the files for a renderer of the app. The build bundles the source and the helpers of the blocks of
// `@fumadocs/notion`, whose entry imports React only for `cache()`, which the React shim gives, so a site installs
// neither Fumadocs nor React.
export default packageBuild({
  entries,
  sources,
  classes: ["{ui,theme}/**/*"],
  alias: { react: REACT_SHIM },
});
