import { packageTests, REACT_SHIM } from "../../scripts/package.ts";

export default packageTests(import.meta.dirname, {
  alias: [
    // React resolves to the shim that the build gives `@fuma-translate/react` and `@fumadocs/json-schema`.
    { find: /^react(\/jsx-runtime)?$/, replacement: REACT_SHIM },
  ],
  // These are transformed, so their imports of React resolve to the shim.
  ssr: { noExternal: ["@fumadocs/json-schema", "@fuma-translate/react"] },
});
