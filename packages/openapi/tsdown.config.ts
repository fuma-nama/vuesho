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

export default packageBuild({
  entries,
  sources,
  inputOptions: {
    // Its entries mark the React modules this build leaves out with "use client".
    checks: { moduleLevelDirective: false },
  },
});
