import { packageBuild } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts" };

// The build bundles only what a site never meets, with no type of theirs in the declarations and no state: fflate,
// which zips the book. `hast-util-from-html`, which parses the HTML of a chapter as a
// browser does, is a dependency, since `@vuesho/local-html` parses received HTML with it too, and so is
// `property-information`, which names the properties of the trees that parser gives (`hast-util-from-parse5` depends on
// it), so the book writes them back by the parser's own table.
export default packageBuild({
  entries,
  platform: "node",
});
