import { packageTests, REACT_SHIM } from "../../scripts/package.ts";

export default packageTests(import.meta.dirname, {
  alias: [{ find: /^react(\/jsx-runtime)?$/, replacement: REACT_SHIM }],
  // These are transformed, so their imports of React resolve to the shim.
  ssr: { noExternal: ["@fumadocs/json-schema", "@fuma-translate/react"] },
});
