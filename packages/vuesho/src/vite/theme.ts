import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import tailwindcss from "@tailwindcss/vite";
import { normalizePath, type Plugin } from "vite";
import { VueshoError } from "../site/error";
import type { BuildPlugins, PluginModule } from "./config";
import { listVueshoPackageFolders, OWN_MANIFEST, readManifest } from "./deps";
import { PREFIX, scanPattern, type Project, type State } from "./state";

const ID = `${PREFIX}theme`;
/** The theme module of the site, in place of `vuesho/theme/default`, when the `theme` option names none. */
export const THEME_FILES = ["src/theme.ts", "src/theme.js"];
/** The stylesheet of the site, in place of the `neutral` color preset. */
export const STYLE_FILES = ["src/theme.css"];
/** The stylesheet of a site without one: the `neutral` color preset. */
const DEFAULT_STYLE = "vuesho/style/neutral.css";
const PACKAGE = path.dirname(OWN_MANIFEST);
/**
 * What each color preset of `vuesho/style` imports, and a site that imports Tailwind CSS itself, which
 * `stylesheetPlugins()` writes for the site: the stylesheet of the UI, `src/css/ui.css`, those of the plugins, and the
 * sources of the classes.
 */
const UI = "vuesho/style/ui.css";
const UI_SOURCE = path.join(PACKAGE, "src/css/ui.css");
/** A file of a module, which can hold classes, rather than a stylesheet or an asset. */
const SCRIPT = /\.(?:[cm]?[jt]sx?|vue)$/;
/**
 * A request of a stylesheet, as `isCSSRequest()` of Vite reads it (`CSS_LANGS_RE`), which no export of Vite gives as a
 * pattern a filter takes.
 */
const CSS_REQUEST = /\.(css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/;

/** The stylesheet of the site, as the theme module imports it: its own, or the `neutral` color preset. */
export function getStylesheet({ find }: Project): string {
  const style = find(STYLE_FILES);
  return style ? normalizePath(style) : DEFAULT_STYLE;
}

/** The file of a module of a plugin, which a package exports or a path from the root names. */
function resolvePluginModuleFile(root: string, { module }: PluginModule): string {
  return module.startsWith("/")
    ? path.join(root, module)
    : createRequire(path.join(root, "package.json")).resolve(module);
}

/**
 * The files that Vite scans for dependencies in development: the theme of the site, and the themes and the modules of
 * components of its plugins, which can be files of packages built on Vuesho, which Vite doesn't pre-bundle.
 */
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
      // The theme module names a package the site doesn't have, which fails where the theme loads.
      continue;
    }

    if (existsSync(file)) files.push(scanPattern(root, file));
  }

  return files;
}

/** `virtual:vuesho/theme`: the theme of the site, the themes of its plugins and their names, and its stylesheet. */
export function themePlugin({ options, getProject: use }: State): Plugin {
  return {
    name: "vuesho:theme",
    enforce: "pre",
    resolveId: { filter: { id: exactRegex(ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${ID}`) },
      async handler() {
        const project = use();
        const { root, find, config } = project;
        const plugins = await config.getBuildPlugins();

        for (const input of await config.listInputs()) this.addWatchFile(input);

        const own = options.theme ? path.resolve(root, options.theme) : find(THEME_FILES);
        let code = "";

        // Only the browser compiles the stylesheet, which a page links in a build and inlines in development
        // (`assets/vite.ts`).
        if (this.environment.name === "client") {
          code += `import ${JSON.stringify(getStylesheet(project))};\n`;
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
        // The plugins as the build read them, which the server checks against its own.
        return `${code}export { default } from ${JSON.stringify(ownTheme)};
export const plugins = [${entries.join(", ")}];
export const built = ${JSON.stringify(plugins.built)};
`;
      },
    },
  };
}

const toCssImport = (file: string) => `@import ${JSON.stringify(normalizePath(file))};`;

/**
 * `@source` of a folder by its path, escaped so that Tailwind CSS reads the path as it is. In `@tailwindcss/oxide` 4.3.5
 * (`scanner/sources.rs`), braces expand over the whole path, and the segments of the path are read as they are up to
 * the first one with a `*`, from which on they are a glob. Tailwind CSS passes the string on without reading its
 * escapes, so the quote is one that the path doesn't hold.
 */
function toCssSource(folder: string, negated = false): string {
  const segments = normalizePath(folder).split("/");
  const globStart = segments.findIndex((each) => each.includes("*"));

  if (globStart !== -1) {
    for (let i = globStart; i < segments.length; i++) {
      segments[i] = segments[i]!.replace(/[[\]{}?*\\]/g, "\\$&");
    }

    // A folder read as a glob would name the folder rather than its files.
    segments.push("**/*");
  }

  const pattern = segments.join("/").replace(/[{}\\]/g, "\\$&");
  const quote = pattern.includes('"') ? "'" : '"';
  return `@source ${negated ? "not " : ""}${quote}${pattern}${quote};`;
}

/**
 * The folders of the modules that the package in `folder` exports, or its folder when it has no `exports`. An `@source`
 * of the package's folder would leave out what a `.gitignore` above it lists, like `dist` in a workspace.
 */
function listExportedFolders(folder: string): string[] {
  const { exports } = readManifest(path.join(folder, "package.json")) ?? {};
  if (exports === undefined) return [folder];

  const folders = new Set<string>();
  const visit = (target: unknown) => {
    if (typeof target === "string") {
      // A pattern like `./dist/ui/*.js` names the files of its folder.
      if (SCRIPT.test(target) || target.endsWith("*")) {
        folders.add(path.join(folder, path.dirname(target.replace(/\*.*$/, "*"))));
      }
    } else if (typeof target === "object" && target !== null) {
      for (const each of Object.values(target)) visit(each);
    }
  };

  visit(exports);

  // A folder in another one is read with it. A folder comes after the folders it is in once they are sorted.
  const listed: string[] = [];
  for (const each of [...folders].sort()) {
    if (!listed.some((parent) => each.startsWith(parent + path.sep))) listed.push(each);
  }

  return listed;
}

/**
 * The stylesheet of the UI and of the plugins of the site, `vuesho/style/ui.css`, which each color preset imports after
 * `tailwindcss`, and the plugin of Tailwind CSS for Vite, which compiles it with the site's stylesheet and the classes
 * of its files: one compile, since a class of two compiles would override the other in the order they load, like
 * `.flex` of a plugin over `md:hidden` of a layout.
 *
 * Tailwind CSS reads the classes of the site's files, as it detects them, and the stylesheet names those of `vuesho` and
 * of the packages built on it: every module they export, which Tailwind CSS doesn't detect in `node_modules`.
 *
 * The stylesheet is a file of `node_modules/.vuesho/style`, where Vuesho writes the JSON Schemas of the collections too,
 * under an alias of its name rather than a virtual module, since Tailwind CSS resolves an `@import` with the resolver of
 * Vite, which applies the aliases and runs no `resolveId` of a plugin (`@tailwindcss/vite` 4.3.5). A stylesheet that
 * inlines it follows the config through `addWatchFile()`, and writes it each time it compiles.
 */
export function stylesheetPlugins({ getProject: use }: State): Plugin[] {
  let ui = "";
  let publicDir = "";

  async function writeStylesheet(plugins: BuildPlugins): Promise<void> {
    const project = use();
    const lines = [toCssImport(UI_SOURCE)];

    for (const each of plugins.stylesheets) {
      try {
        lines.push(toCssImport(resolvePluginModuleFile(project.root, each)));
      } catch (error) {
        throw new VueshoError(
          `The plugin "${each.plugin}" has its styles in "${each.module}", which can't be found from the root of the project: install its package, or check that it exports this stylesheet.`,
          { cause: error },
        );
      }
    }

    // The site's static files and Nitro's output are no code of it. Nitro's folder ends with a slash.
    for (const folder of [publicDir, project.nitroOptions.output.dir]) {
      if (folder) lines.push(toCssSource(path.resolve(folder), true));
    }

    for (const folder of listVueshoPackageFolders(project.builtOnVuesho)) {
      for (const each of listExportedFolders(folder)) lines.push(toCssSource(each));
    }

    // An unchanged file keeps its time, which Tailwind CSS compares to set its compiler up again.
    const content = `${lines.join("\n")}\n`;
    if (existsSync(ui) && readFileSync(ui, "utf8") === content) return;

    await mkdir(path.dirname(ui), { recursive: true });
    await writeFile(ui, content);
  }

  const plugin: Plugin = {
    name: "vuesho:stylesheet",
    enforce: "pre",
    config() {
      ui = path.join(use().root, "node_modules/.vuesho/style/ui.css");

      return { resolve: { alias: [{ find: UI, replacement: ui }] } };
    },
    configResolved(config) {
      publicDir = config.publicDir;
    },
    transform: {
      // The stylesheets only.
      filter: { id: CSS_REQUEST },
      // Before Tailwind CSS compiles them, so an error fails the stylesheet that imports the file.
      order: "pre",
      async handler(code, id) {
        const { find, config } = use();
        const own = find(STYLE_FILES);
        if (
          !code.includes("vuesho/style/") &&
          !(own && id.split("?", 1)[0] === normalizePath(own))
        ) {
          return;
        }

        for (const input of await config.listInputs()) this.addWatchFile(input);
        await writeStylesheet(await config.getBuildPlugins());
      },
    },
  };

  // Tailwind CSS's transform runs after the plugin's.
  return [plugin, ...tailwindcss()];
}
