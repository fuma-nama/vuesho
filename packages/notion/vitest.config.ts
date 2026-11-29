import { packageTests, REACT_SHIM } from "../../scripts/package.ts";

// React resolves to the shim that the build gives the source of `@fumadocs/notion`, which is transformed for it.
export default packageTests(import.meta.dirname, {
  alias: [{ find: /^react$/, replacement: REACT_SHIM }],
  ssr: { noExternal: ["@fumadocs/notion"] },
});
