import Docs from "vuesho/layouts/docs";
import Glass from "vuesho/layouts/glass";
import Notebook from "vuesho/layouts/notebook";
import Spacious from "vuesho/layouts/spacious";
import { h } from "vue";
import { baseTheme } from "vuesho/theme";
import type { TestSite } from "@vuesho/testing/app";
import theme, { AIChat } from "../../src/theme/chat";

/** The layouts that dock the chat. */
export const layouts = {
  docs: Docs,
  notebook: Notebook,
  glass: Glass,
  spacious: Spacious,
};

/** the theme of `chatPlugin()`, as the site receives it, with the layouts that dock the chat */
export const entry = {
  plugin: "ai:chat",
  module: "@vuesho/ai/theme/chat",
  theme: { ...theme, layouts },
};

const suggestions = ["How do I deploy?", "What is a plugin?"];
const description = () => "Answers come from the Acme docs.";

/** A site whose theme replaces the panel of the plugin through its layout props, as the docs show. */
export const customSite: TestSite = {
  theme: {
    extends: baseTheme,
    layoutProps: () => ({
      aiChat: { panel: () => h(AIChat, { suggestions }, { description }) },
    }),
  },
  plugins: [entry],
};
