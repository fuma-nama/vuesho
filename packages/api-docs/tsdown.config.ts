import path from "node:path";
import { packageBuild, REACT_SHIM, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  "json-schema": "src/json-schema/index.ts",
  "json-schema/bundle": "src/json-schema/bundle.ts",
  "json-schema/typescript": "src/json-schema/typescript.ts",
  // It runs on the server only, like the rendering of Markdown, so it is apart from the main entry, which the app
  // imports.
  server: "src/server.ts",
};
export const sources = {
  ...uiModules(import.meta.dirname, [
    "auto-anchor",
    "components/badge",
    "components/copy-typescript",
    "components/defaults",
    "components/dialog",
    "components/example",
    "components/playground/fields",
    "components/playground/json-editor",
    "components/playground/log",
    "components/playground/panels",
    "components/playground/param-input",
    "components/playground/result",
    "components/playground/schema",
    "components/playground/server-select",
    "components/schema",
    "components/segmented",
    "components/select",
    "components/select-tab",
    "components/spinner",
    "primitives/hover-popover",
    "utils/use-server-store",
  ]),
  "./css/*": "./src/css/*",
};

// The build bundles only what a site never meets:
// - `@fumadocs/json-schema` and `@fuma-translate/react`, parts of Fumadocs whose React hooks resolve to the React shim
//   below, since a site installs neither Fumadocs nor React.
// - `@fumari/json-schema-ts`, which only `json-schema/typescript` uses, with no type of its own in the declarations.
// - `@scalar/json-magic`, with `pathe`. It depends on `undici` (`^8.12.4`), which
//   `dist/bundle/plugins/fetch-urls/fetch-public-url.js` imports statically to fetch only public hosts. That path runs
//   only when `bundle()` is given `blockPrivateNetworks`, which this package never gives, and the shim below replaces
//   it, while a dependency would bring a Node HTTP client into every site with an API page. Its proxies mark
//   themselves with `Symbol`s of its module, so they need one copy in a page: the integrations get the proxies and
//   `getRaw` only through `json-schema`.
// `@scalar/helpers` is a dependency at the version that `@scalar/json-magic` pins, since `@vuesho/openapi` has it too,
// so the bundled code of both packages imports one copy.
export default packageBuild({
  entries,
  sources,
  classes: ["ui/**/*"],
  alias: {
    // The entry of `@fuma-translate/react` has its React hooks next to what is bundled.
    react: REACT_SHIM,
    "react/jsx-runtime": REACT_SHIM,
    // `@scalar/json-magic` imports it in a module that `bundle()` never reaches.
    undici: path.resolve("src/shims/undici.ts"),
  },
  // `@fuma-translate/react` has "use client", a directive of React that the bundled translations have no use for.
  inputOptions: { checks: { moduleLevelDirective: false } },
});
