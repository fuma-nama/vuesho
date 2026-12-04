import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import tailwindcss from "@tailwindcss/vite";
import { normalizePath, type Plugin } from "vite";
import { VueshoError } from "../site/error";
import type { PluginModule } from "./config";
import { OWN_MANIFEST } from "./deps";
import { PREFIX, scanPattern, type State } from "./state";

const ID = `${PREFIX}theme`;
export const THEME_FILES = ["src/theme.ts", "src/theme.js"];
export const STYLE_FILES = ["src/theme.css"];
const DEFAULT_STYLE = "vuesho/style/neutral.css";
const UI = "vuesho/style/ui.css";
const UI_SOURCE = path.join(path.dirname(OWN_MANIFEST), "src/css/ui.css");

function resolvePluginModuleFile(root: string, { module }: PluginModule): string {
  return module.startsWith("/")
    ? path.join(root, module)
    : createRequire(path.join(root, "package.json")).resolve(module);
}

/** The themes and components of the plugins, which Vite doesn't scan in the packages it doesn't pre-bundle. */
export async function listScannedThemes({ options, getProject }: State): Promise<string[]> {
  const { root, config } = getProject();
  const files = options.theme
    ? [scanPattern(root, path.resolve(root, options.theme))]
    : [...THEME_FILES];

  // A plugin the build can't create fails where the theme loads.
  const themes = await config.getBuildPlugins().then(
    ({ themes, components }) => [...themes, ...components.values()],
    () => [],
  );

  for (const theme of themes) {
    let file: string;
    try {
      file = resolvePluginModuleFile(root, theme);
    } catch {
      // A package the site doesn't have fails where the theme loads.
      continue;
    }

    if (existsSync(file)) files.push(scanPattern(root, file));
  }

  return files;
}

export function themePlugin({ options, getProject: use }: State): Plugin {
  return {
    name: "vuesho:theme",
    enforce: "pre",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      async handler() {
        const { root, find, config, isDev } = use();
        const plugins = await config.getBuildPlugins();

        for (const input of await config.listInputs()) this.addWatchFile(input);

        const style = find(STYLE_FILES);
        const own = options.theme ? path.resolve(root, options.theme) : find(THEME_FILES);
        let code = "";

        // The server of a build links the stylesheet that the browser's build emits.
        if (isDev || this.environment.config.consumer === "client") {
          code += `import ${JSON.stringify(style ? normalizePath(style) : DEFAULT_STYLE)};\n`;
        }

        const entries: string[] = [];

        for (const [i, { plugin, module }] of plugins.themes.entries()) {
          if (!(await this.resolve(module, path.join(root, "index.html")))) {
            throw new VueshoError(
              `The plugin "${plugin}" has its UI in "${module}", which can't be found from the root of the project: install its package, or check that it exports this module.`,
            );
          }

          code += `import theme${i} from ${JSON.stringify(module)};\n`;
          entries.push(
            `{ plugin: ${JSON.stringify(plugin)}, module: ${JSON.stringify(module)}, theme: theme${i} }`,
          );
        }

        const ownTheme = own ? normalizePath(own) : "vuesho/theme/default";
        return `${code}export { default } from ${JSON.stringify(ownTheme)};
export const plugins = [${entries.join(", ")}];
export const built = ${JSON.stringify(plugins.built)};
`;
      },
    },
  };
}

/**
 * `vuesho/style/ui.css` imports the stylesheets of the UI and of the plugins, so Tailwind CSS compiles them in one
 * stylesheet. It is a file behind an alias rather than a virtual module, since Tailwind CSS resolves `@import` with
 * Vite's resolver, which runs no plugin's `resolveId` (`@tailwindcss/vite` 4.3.5).
 */
export function stylesheetPlugins({ getProject: use }: State) {
  let file = "";
  let started: Promise<void> | undefined;

  async function writeStylesheet(): Promise<void> {
    const { root, config } = use();
    const imports = [UI_SOURCE];

    for (const { module } of (await config.getBuildPlugins()).stylesheets) {
      imports.push(module.startsWith("/") ? path.join(root, module) : module);
    }

    const content = imports
      .map((each) => `@import ${JSON.stringify(normalizePath(each))};\n`)
      .join("");
    if (existsSync(file) && readFileSync(file, "utf8") === content) return;

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }

  const plugin: Plugin = {
    name: "vuesho:stylesheet",
    enforce: "pre",
    config() {
      file = path.join(use().root, "node_modules/.vuesho/style/ui.css");

      return { resolve: { alias: [{ find: UI, replacement: file }] } };
    },
    async buildStart() {
      // In development, a config that fails to evaluate fails where the site reads it.
      started ??= writeStylesheet().catch((error: unknown) => {
        if (!use().isDev) throw error;
      });
      await started;
    },
  };

  return {
    plugins: [plugin, ...tailwindcss()],
    update: () => writeStylesheet().catch(() => {}),
  };
}
