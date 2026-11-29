import Docs from "vuesho/layouts/docs";
import type { createContentApp } from "@vuesho/testing/app";
import page from "../../src/theme";
import text from "../../src/theme/text";

/**
 * The theme of `feedbackPlugin()` as a site receives it, with the docs layout: the theme of page feedback, or the one
 * with text feedback too. Its slots are typed by the `ThemeSlots` of the built `vuesho/client`, which the layouts declare
 * `page-bottom` on, while the entry is the type of the test app.
 */
export const entryOf = (theme: "page" | "text"): Parameters<typeof createContentApp>[0] => ({
  plugin: "feedback",
  module: theme === "text" ? "@vuesho/feedback/theme/text" : "@vuesho/feedback/theme",
  theme: {
    ...(theme === "text" ? text : page),
    layouts: { docs: Docs },
  } as never,
});
