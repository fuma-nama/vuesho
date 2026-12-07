import path from "node:path";
import { packageBuild, REACT_SHIM, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  "json-schema": "src/json-schema/index.ts",
  "json-schema/bundle": "src/json-schema/bundle.ts",
  "json-schema/typescript": "src/json-schema/typescript.ts",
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

export default packageBuild({
  entries,
  sources,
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
