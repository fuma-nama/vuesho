import { packageTests } from "../../scripts/package.ts";

export default packageTests(import.meta.dirname, {
  // The build bundles it, so it imports the `graphql` of the tests, as it imports the one of a site.
  ssr: { noExternal: ["@fumadocs/graphql"] },
});
