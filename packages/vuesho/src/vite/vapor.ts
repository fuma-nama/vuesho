import { exactRegex } from "@rolldown/pluginutils";
import type { Plugin } from "vite";
import { MagicString, parse } from "vue/compiler-sfc";
import { PREFIX } from "./state";

// A component in Vapor mode runs in the app of the virtual DOM once the app has Vue's `vaporInteropPlugin`. In the
// browser, each Vapor component, a `.vue` file or a Markdown page, imports the module that hands the plugin to the app
// (`app/vapor.ts`), so a site without one loads no code of Vapor. Vue's compiler marks a component as Vapor when a
// `<script>` or the `<template>` has the attribute `vapor`, which the transform reads from the parsed descriptor.

const ID = `${PREFIX}vapor`;
/** The import of the interop, which the compile of a Markdown page adds to a Vapor page of the browser. */
export const VAPOR_IMPORT = `import ${JSON.stringify(ID)};`;

/** Adds to each Vapor `.vue` file of the browser the import of the interop. */
export function vaporPlugin(): Plugin {
  return {
    name: "vuesho:vapor",
    // Before `@vitejs/plugin-vue`, which reads the scripts as written.
    enforce: "pre",
    applyToEnvironment: (environment) => environment.config.consumer === "client",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      handler: () =>
        `import { vaporInteropPlugin } from "vue";\nimport { installVaporInterop } from "vuesho/internal";\ninstallVaporInterop(vaporInteropPlugin);\n`,
    },
    transform: {
      // A virtual module whose id ends in `.vue` is not such a file.
      filter: { id: { include: /\.vue$/, exclude: /^\0/ }, code: /\bvapor\b/ },
      handler(code, id) {
        const { descriptor } = parse(code, { filename: id, sourceMap: false });
        // Only the versions of Vue that have Vapor set `vapor`, for a `<script>` or a `<template>` with the attribute.
        if (!(descriptor as { vapor?: boolean }).vapor) return;

        // The content of the `<script>` of a Vapor component, or the end of a component in Vapor mode without one.
        const script = descriptor.scriptSetup ?? descriptor.script;
        const s = new MagicString(code);
        if (script) s.appendLeft(script.loc.start.offset, VAPOR_IMPORT);
        else s.append(`\n<script setup>${VAPOR_IMPORT}</script>\n`);
        return { code: s.toString(), map: s.generateMap({ hires: "boundary", source: id }) };
      },
    },
  };
}
