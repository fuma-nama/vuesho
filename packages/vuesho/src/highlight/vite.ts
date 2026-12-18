import { exactRegex } from "@rolldown/pluginutils";
import type { Plugin } from "vite";
import { PREFIX, toValueModule, type State } from "../vite/state";
import type { AppHighlightOptions } from "./highlighter";

const ID = `${PREFIX}highlight-options`;

export function highlightOptionsPlugin({ getProject: use }: State): Plugin {
  return {
    name: "vuesho:highlight-options",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      async handler() {
        const { config } = use();
        const plugins = await config.getBuildPlugins();

        for (const input of await config.listInputs()) this.addWatchFile(input);
        const { themes, theme, langs, langAlias, tokenizeMaxLineLength } =
          plugins.getSiteMarkdown()?.highlight ?? {};
        return toValueModule({
          themes,
          theme,
          langs,
          langAlias,
          tokenizeMaxLineLength,
        } satisfies AppHighlightOptions);
      },
    },
  };
}
