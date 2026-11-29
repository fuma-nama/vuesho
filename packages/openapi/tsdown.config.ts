import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  requests: "src/requests/index.ts",
  client: "src/client/index.ts",
  playground: "src/playground/index.ts",
  scalar: "src/scalar.ts",
};
const ui = uiModules(import.meta.dirname, ["", "playground/client", "scalar"]);

export const sources = {
  "./theme": "./src/theme.ts",
  ...ui,
  "./css/*": "./src/css/*",
};

// The build bundles only what a site never meets, with no state:
// - `@scalar/openapi-upgrader`, which upgrades a document on the server, and `js2xml` of `xml-js`, which the media
//   adapters run in the page.
// - The requests and the browser fetcher of `fumadocs-openapi`, whose entries hold them with React. The bundle and
//   the declarations take only what these import, which is no React. Its `dist` inlines `xml-js` for its generators,
//   and no entry exports the media adapters that the package ports, which import `xml-js` again, so a page of an
//   operation carries it twice: 6,972 bytes minified and 245 bytes gzip on the docs site.
// `@scalar/helpers` is a dependency at the version that `@scalar/openapi-upgrader` pins, since `@vuesho/api-docs` has
// it too, so the bundled code of both packages imports one copy.
export default packageBuild({
  entries,
  sources,
  classes: ["ui/**/*", "server.ts"],
  // Its entries mark the React modules this build leaves out with "use client".
  inputOptions: { checks: { moduleLevelDirective: false } },
});
