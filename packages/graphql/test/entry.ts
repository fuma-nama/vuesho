import type { PluginThemeEntry } from "@vuesho/testing/app";
import type { createGraphQLRenderer } from "../src/client";
import theme from "../src/theme";

type Page = ReturnType<typeof createGraphQLRenderer>;

export const graphqlEntry = (Page?: Page): PluginThemeEntry => ({
  plugin: "graphql",
  module: "@vuesho/graphql/theme",
  theme: Page ? { bodies: { graphql: Page } } : theme,
});
