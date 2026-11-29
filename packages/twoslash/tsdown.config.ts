import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };
export const sources = {
  "./ui": "./src/ui/index.ts",
  "./popups": "./src/popups/index.ts",
  "./css/*": "./src/css/*",
};

// The build of a site runs the transformer in Node. It bundles nothing: `@shikijs/twoslash`, whose options and renderer
// are part of the options of `twoslashPlugin()`, markdown-it, which `vuesho` has too, and `hast-util-to-html`, which
// writes the popups, are dependencies. `twoslash-vue` and TypeScript are peers. The types of `hast`, which `completionIcons` and
// `customTagIcons` take, and those of Shiki are optional peers, as for `vuesho`, so they are the site's copies.
export default packageBuild({
  entries,
  sources,
  platform: "node",
});
