import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { VueshoError } from "../site/error";

/**
 * Serves the module of an engine that `imports` of `package.json` names, like `#vuesho/zbsearch-database`, with the
 * default exports of the modules that the options of its plugin name, each a package export or a path from the root of
 * the project, as the theme of a plugin is. The server and the browser both import it, so both search with the same
 * modules. Vite resolves the import to the file that `imports` names before a plugin of the site can, so this loads
 * that file.
 */
export function engineModulesPlugin(
  specifier: `#vuesho/${string}`,
  plugin: string,
  modules: Record<string, string | undefined>,
): Plugin {
  // The file in Vite's form of an id, with `/` on Windows too.
  const file = fileURLToPath(import.meta.resolve(specifier)).replaceAll("\\", "/");

  return {
    name: `vuesho:${specifier.slice("#vuesho/".length)}`,
    async load(id) {
      if (id !== file) return;

      const importer = path.join(this.environment.config.root, "index.html");
      const names: string[] = [];
      let code = "";

      for (const [name, module] of Object.entries(modules)) {
        if (module === undefined) continue;

        const resolved = await this.resolve(module, importer);
        if (!resolved) {
          throw new VueshoError(
            `\`${name}\` of \`${plugin}()\` names "${module}", which can't be found from the root of the project: give a path from the root, like "/src/search-${name}.ts", or a module that a package exports.`,
          );
        }

        code += `import ${name} from ${JSON.stringify(resolved.id)};\n`;
        names.push(name);
      }

      return `${code}export default { ${names.join(", ")} };\n`;
    },
  };
}
