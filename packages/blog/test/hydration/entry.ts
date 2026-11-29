import type { createContentApp } from "@vuesho/testing/app";
import theme from "../../src/theme";

/**
 * The theme of `blogPlugin()` as a site receives it. Its types are those of the built `vuesho/client`, while the entry
 * is the type of the test app.
 */
export const entry: Parameters<typeof createContentApp>[0] = {
  plugin: "blog",
  module: "@vuesho/blog/theme",
  theme: theme as never,
};
