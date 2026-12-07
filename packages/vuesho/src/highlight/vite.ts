import { exactRegex } from "@rolldown/pluginutils";
import type { Plugin } from "vite";
import { PREFIX, toValueModule, type State } from "../vite/state";

const ID = `${PREFIX}code-themes`;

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
