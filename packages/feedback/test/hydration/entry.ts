import Docs from "vuesho/layouts/docs";
import type { createContentApp } from "@vuesho/testing/app";
import page from "../../src/theme";
import text from "../../src/theme/text";

export const entryOf = (theme: "page" | "text"): Parameters<typeof createContentApp>[0] => ({
  plugin: "feedback",
  module: theme === "text" ? "@vuesho/feedback/theme/text" : "@vuesho/feedback/theme",
  theme: {
    ...(theme === "text" ? text : page),
    layouts: { docs: Docs },
  } as never,
});
