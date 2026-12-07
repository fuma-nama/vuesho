import { exactRegex } from "@rolldown/pluginutils";
import type { Plugin } from "vite";
import { MagicString, parse } from "vue/compiler-sfc";
import { PREFIX } from "./state";

const ID = `${PREFIX}vapor`;
export const VAPOR_IMPORT = `import ${JSON.stringify(ID)};`;

export function vaporPlugin(): Plugin {
  return {
    name: "vuesho:vapor",
    enforce: "pre",
    applyToEnvironment: (environment) => environment.config.consumer === "client",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      handler: () =>
        `import { vaporInteropPlugin } from "vue";\nimport { installVaporInterop } from "vuesho/internal";\ninstallVaporInterop(vaporInteropPlugin);\n`,
    },
    transform: {
      filter: { id: { include: /\.vue$/, exclude: /^\0/ }, code: /\bvapor\b/ },
      handler(code, id) {
        const { descriptor } = parse(code, { filename: id, sourceMap: false });
        if (!(descriptor as { vapor?: boolean }).vapor) return;

        const script = descriptor.scriptSetup ?? descriptor.script;
        const s = new MagicString(code);
        if (script) s.appendLeft(script.loc.start.offset, VAPOR_IMPORT);
        else s.append(`\n<script setup>${VAPOR_IMPORT}</script>\n`);
        return { code: s.toString(), map: s.generateMap({ hires: "boundary", source: id }) };
      },
    },
  };
}
