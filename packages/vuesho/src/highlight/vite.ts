import { exactRegex } from "@rolldown/pluginutils";
import type { Plugin } from "vite";
import { PREFIX, toValueModule, type State } from "../vite/state";

const ID = `${PREFIX}code-themes`;

/**
 * `virtual:vuesho/code-themes`, the code themes of `markdown.highlight` of the config, or `undefined` for the built-in
 * ones. `markdown` holds values that the build evaluates in Node, which a page can't import, but code themes are JSON,
 * so the module holds the values themselves, for the highlighter of the app.
 */
export function codeThemesPlugin({ getProject: use }: State): Plugin {
  return {
    name: "vuesho:code-themes",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      async handler() {
        const { config } = use();
        const plugins = await config.getBuildPlugins();

        for (const input of await config.listInputs()) this.addWatchFile(input);
        return toValueModule(plugins.getSiteMarkdown()?.highlight?.themes);
      },
    },
  };
}
