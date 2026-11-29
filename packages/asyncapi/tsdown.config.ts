import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {
  index: "src/index.ts",
  client: "src/client/index.ts",
  playground: "src/playground/index.ts",
};
const ui = uiModules(import.meta.dirname, [""]);

export const sources = {
  "./theme": "./src/theme.ts",
  ...ui,
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
  classes: ["ui/**/*", "server.ts"],
  // The entry of `@fumadocs/asyncapi` that holds its code usages marks its React modules, which this build leaves out,
  // with "use client".
  inputOptions: { checks: { moduleLevelDirective: false } },
  plugins: [
    {
      // The code usages of `@fumadocs/asyncapi` dereference schemas with `@fumadocs/json-schema`, which a page has
      // once, from `@vuesho/api-docs`.
      name: "json-schema",
      resolveId: (id) =>
        id === "@fumadocs/json-schema"
          ? { id: "@vuesho/api-docs/json-schema", external: true }
          : undefined,
    },
  ],
});
