import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  client: "src/client/index.ts",
  playground: "src/playground/index.ts",
};
const ui = uiModules(import.meta.dirname, ["", "playground"]);

export const sources = {
  "./theme": "./src/theme.ts",
  ...ui,
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  classes: ["ui/**/*", "client/generate-schema-ui.ts", "server.ts"],
  // The headless parts of the playground and the code usages of `@fumadocs/graphql` are bundled from entries that hold
  // them with React modules, marked with "use client", which this build leaves out.
  inputOptions: { checks: { moduleLevelDirective: false } },
});
