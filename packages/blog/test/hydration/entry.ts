import type { createContentApp } from "@vuesho/testing/app";
import theme from "../../src/theme";

export const entry: Parameters<typeof createContentApp>[0] = {
  plugin: "blog",
  module: "@vuesho/blog/theme",
  theme: theme as never,
};
