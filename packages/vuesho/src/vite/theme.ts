import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { exactRegex } from "@rolldown/pluginutils";
import { compile } from "tailwindcss";
import { normalizePath, type DevEnvironment, type Plugin, type ViteDevServer } from "vite";
import { getErrorDetail, VueshoError } from "../site/error";
import type { BuildPlugins, PluginModule } from "./config";
import { OWN_MANIFEST } from "./deps";
import { PREFIX, scanPattern, type State } from "./state";

const ID = `${PREFIX}theme`;
/** The theme module of the site, in place of `vuesho/theme/default`, when the `theme` option names none. */
export const THEME_FILES = ["src/theme.ts", "src/theme.js"];
/** The stylesheet of the site, in place of the `neutral` color preset. */
export const STYLE_FILES = ["src/theme.css"];
/** The stylesheet of a site without one: the UI compiled in the `neutral` color preset. */
const DEFAULT_STYLE = "vuesho/style/neutral.css";
const PACKAGE = path.dirname(OWN_MANIFEST);
/** What a color preset of `vuesho/style` imports, and what a site with Tailwind CSS imports. */
const UI = "vuesho/style/ui.css";
const PRESET = "vuesho/css/preset.css";
/** What a site with Tailwind CSS imports in place of the preset, with the classes of the layouts it renders. */
const SHARED = "vuesho/css/shared.css";
/**
 * A request of a stylesheet, as `isCSSRequest()` of Vite reads it (`CSS_LANGS_RE`), which no export of Vite gives as a
 * pattern a filter takes.
 */
const CSS_REQUEST = /\.(css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/;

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
        const { root, find, config } = use();
        const plugins = await config.getBuildPlugins();

        for (const input of await config.listInputs()) this.addWatchFile(input);

        const style = find(STYLE_FILES);
        const own = options.theme ? path.resolve(root, options.theme) : find(THEME_FILES);
        let code = `import ${JSON.stringify(style ? normalizePath(style) : DEFAULT_STYLE)};\n`;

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

/** A stylesheet that Tailwind CSS imports, by its path or its package, or a module of its plugins. */
function resolveCss(id: string, base: string): string {
  if (path.isAbsolute(id)) return id;
  if (/^\.\.?\//.test(id)) return path.resolve(base, id);
  // `tailwindcss` exports its stylesheet under the condition `style`, which Node's resolution doesn't read.
  if (id === "tailwindcss") return createRequire(OWN_MANIFEST).resolve("tailwindcss/index.css");
  return createRequire(path.join(base, "noop.js")).resolve(id);
}

/**
 * Writes the stylesheet of the UI and of the plugins as files of `node_modules/.vuesho/style`, where Vuesho writes the
 * JSON Schemas of the collections too: `vuesho/style/ui.css`, the compiled one that each color preset imports, and the
 * sources that a site with Tailwind CSS compiles itself, each with the stylesheets of the plugins: `vuesho/css/preset.css`
 * and `vuesho/css/shared.css`, which leaves out the classes of the layouts that have their own.
 *
 * They are files under aliases of their names rather than virtual modules, since stylesheets import them with
 * `@import`, which Vite inlines with its own resolver and `fs.readFile`, running no `resolveId` or `load` of a plugin
 * (the `postcss-import` options of `compileCSS()` in Vite 8.3.8). Vite documents that aliases apply to a CSS `@import`
 * (https://vite.dev/guide/features#import-inlining-and-rebasing). For the same reason, a stylesheet that inlined them
 * doesn't follow the config through `addWatchFile()`, so `update()` writes them again after a change of the config.
 */
export function stylesheetPlugin({ getProject: use }: State) {
  let ui = "";
  let preset = "";
  let shared = "";
  let server: ViteDevServer | undefined;
  /** The stylesheets that the compile read, whose change compiles it again. */
  let styles = new Set<string>();
  /** The write for the plugins of an evaluation, which the stylesheets that import the files share. */
  let written: { plugins: BuildPlugins; done: Promise<boolean> } | undefined;

  async function writeStylesheets(plugins: BuildPlugins): Promise<boolean> {
    const { root } = use();
    const stylesheets = plugins.stylesheets.map((each) => {
      try {
        return resolvePluginModuleFile(root, each);
      } catch (error) {
        throw new VueshoError(
          `The plugin "${each.plugin}" has its styles in "${each.module}", which can't be found from the root of the project: install its package, or check that it exports this stylesheet.`,
          { cause: error },
        );
      }
    });

    // The stylesheet of the UI and of the plugins of the site: one compile of Tailwind CSS, since a class of two
    // compiles would override the other in the order they load, like `.flex` of a plugin over `md:hidden` of a layout.
    //
    // The compile takes 52 ms of a build of 2.0 s of `examples/basic`, and a build that read it compiled beforehand
    // took as long, with the same peak memory (Node 24, Apple Silicon, five builds of each).
    const read = new Set<string>();
    let css: string;

    try {
      const input = [
        `@import "tailwindcss" source(none);`,
        `@import "vuesho/css/lib/default-colors.css";`,
        `@import "${PRESET}";`,
        ...stylesheets.map(toCssImport),
      ].join("\n");

      const compiler = await compile(input, {
        base: PACKAGE,
        loadStylesheet: async (id, base) => {
          const file = resolveCss(id, base);
          read.add(normalizePath(file));

          return { path: file, base: path.dirname(file), content: readFileSync(file, "utf8") };
        },
        loadModule: async (id, base) => {
          const file = resolveCss(id, base);
          const module = (await import(pathToFileURL(file).href)) as { default: object };

          return { path: file, base: path.dirname(file), module: module.default };
        },
      });

      css = compiler.build([]);
    } catch (error) {
      throw new VueshoError(
        `The stylesheet of the UI and of the plugins fails to compile with Tailwind CSS: ${getErrorDetail(error)}`,
        { cause: error },
      );
    }

    styles = read;

    const withPlugins = (file: string) =>
      `${[path.join(PACKAGE, file), ...stylesheets].map(toCssImport).join("\n")}\n`;
    const contents: [string, string][] = [
      [ui, css],
      [preset, withPlugins("src/css/preset.css")],
      [shared, withPlugins("src/css/shared.css")],
    ];

    await mkdir(path.dirname(ui), { recursive: true });

    let changed = false;

    for (const [file, content] of contents) {
      if (existsSync(file) && readFileSync(file, "utf8") === content) continue;
      await writeFile(file, content);
      changed = true;
    }

    return changed;
  }

  /** Writes the files for the plugins of the current evaluation, once, and tells whether one changed. */
  async function write(): Promise<boolean> {
    const plugins = await use().config.getBuildPlugins();
    if (written?.plugins !== plugins) written = { plugins, done: writeStylesheets(plugins) };

    return written.done;
  }

  /** Writes the files again, and updates the stylesheets that inlined them. */
  async function rewrite(): Promise<void> {
    if (!server) return;

    try {
      if (!(await write())) return;

      for (const environment of Object.values(server.environments) as DevEnvironment[]) {
        for (const file of [ui, preset, shared]) {
          for (const mod of environment.moduleGraph.getModulesByFile(file) ?? []) {
            await environment.reloadModule(mod);
          }
        }
      }
    } catch (error) {
      server.config.logger.error(getErrorDetail(error));
    }
  }

  const plugin: Plugin = {
    name: "vuesho:stylesheet",
    enforce: "pre",
    config() {
      const dir = path.join(use().root, "node_modules/.vuesho/style");
      ui = path.join(dir, "ui.css");
      preset = path.join(dir, "preset.css");
      shared = path.join(dir, "shared.css");

      return {
        resolve: {
          alias: [
            { find: UI, replacement: ui },
            { find: PRESET, replacement: preset },
            { find: SHARED, replacement: shared },
          ],
        },
      };
    },
    configureServer(dev) {
      server = dev;
    },
    transform: {
      // The stylesheets only.
      filter: { id: CSS_REQUEST },
      // Before Vite's plugin of CSS inlines the imports, so an error fails the stylesheet that imports the files.
      order: "pre",
      async handler(code, id) {
        const own = use().find(STYLE_FILES);
        const imports =
          code.includes("vuesho/style/") || code.includes(PRESET) || code.includes(SHARED);
        if (imports || (own && id.split("?", 1)[0] === normalizePath(own))) await write();
      },
    },
    watchChange(file) {
      if (!written || !styles.has(file)) return;
      written = undefined;

      return rewrite();
    },
  };

  return {
    plugin,
    /** Writes the files again after a change of the config, once a stylesheet imported them. */
    update: async () => void (written && (await rewrite())),
  };
}
