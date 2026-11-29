// The theme of `graphqlPlugin()` as a site receives it, for the tests on the server and in the browser.
import type { PluginThemeEntry } from "@vuesho/testing/app";
import type { createGraphQLRenderer } from "../src/client";
import theme from "../src/theme";

type Page = ReturnType<typeof createGraphQLRenderer>;

/** The theme of the plugin, with `Page` as the body of its pages when it is given. */
export const graphqlEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "graphql",
  module: "@vuesho/graphql/theme",
  theme: Page ? { bodies: { graphql: Page } } : theme,
});
