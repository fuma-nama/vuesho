import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  schema: "src/schema.ts",
};
export const sources = {
  "./theme": "./src/theme/index.ts",
  "./theme/live": "./src/theme/live.ts",
  ...uiModules(import.meta.dirname, []),
};

// The build bundles `@sanity/preview-url-secret` into the chunk of the preview, which only a site with `preview` loads,
// since the site never meets it: `enablePreview()` of `src/preview.ts` uses the result of its `validatePreviewUrl()`
// and hands out none of its types or objects, a site installs `@sanity/client` and not the Studio that depends on it,
// which runs apart, no other package of Vuesho has it, and its functions keep no state.
export default packageBuild({ entries, sources });
