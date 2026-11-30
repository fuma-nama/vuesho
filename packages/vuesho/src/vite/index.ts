import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { normalizePath, type PluginOption } from "vite";
// Nitro's types of the `nitro` key of a Vite config, which the declarations of `vuesho/vite` bring to a site.
import "nitro/vite";
import { assetsPlugins } from "../assets/vite";
import { collectionsPlugin } from "../content/vite";
import { customPagesPlugin } from "../custom-pages/vite";
import { codeThemesPlugin } from "../highlight/vite";
import { markdownFormPlugin } from "../markdown/vite/markdown-form";
import { createPageComponents, createSlugModules } from "../markdown/vite/modules";
import { markdownPagesPlugins } from "../markdown/vite/plugin";
import { PAGES_DIR } from "../routes/paths";
import { VueshoError } from "../site/error";
import { appPlugins } from "./app";
import { CONFIG_FILES, configModulePlugin, evaluateConfig } from "./config";
import { findPackagesBuiltOnVuesho, optionalPeersPlugin } from "./deps";
import { loadNitroOptions, nitroPlugins } from "./nitro";
import { createSiteVitePlugins } from "./site-vite-plugins";
import { PLUGIN_NAME, type Project, type State, type VueshoApi, type VueshoOptions } from "./state";
import { STYLE_FILES, stylesheetPlugin, THEME_FILES, themePlugin } from "./theme";
import { vaporPlugin } from "./vapor";

/** The files of the config, the theme and its stylesheet, from the root. */
const RESTART_FILES = new Set([...CONFIG_FILES, ...THEME_FILES, ...STYLE_FILES]);

/** Vuesho: your content as a docs site, served and built by Nitro, whose options are the `nitro` key of the config. */
export default function vuesho(options: VueshoOptions = {}): PluginOption[] {
  let project: Project | undefined;
  const state: State = {
    options,
    getProject() {
      if (!project) {
        throw new VueshoError("The plugin `vuesho` reads the project once Vite's config is known.");
      }

      return project;
    },
    buildModules: new Map(),
    imageSizeReads: new Map(),
    components: createPageComponents(() => state.getProject()),
    slug: createSlugModules(() => state.getProject()),
    runsScript: false,
  };

  const collections = collectionsPlugin(state);
  const api: VueshoApi = {
    runScript() {
      state.runsScript = true;
    },
    writeEditorFiles: collections.writeEditorFiles,
  };

  const stylesheet = stylesheetPlugin(state);
  const vitePlugins = createSiteVitePlugins(state);
  /** The updates of the outputs of the config, one change after another. */
  let updating = Promise.resolve();

  return [
    {
      name: PLUGIN_NAME,
      enforce: "pre",
      api,
      async config(config, env) {
        let root = path.resolve(config.root ?? process.cwd());
        if (!config.resolve?.preserveSymlinks && existsSync(root)) root = realpathSync(root);

        // Nitro loads the `.env` files into `process.env` in its own `config` hook, after the plugins of Vuesho first
        // run the config of the site, whose top-level code would read none of them.
        const nitroOptions = await loadNitroOptions(root, env, config.nitro);

        const find = (names: string[]) => {
          for (const name of names) {
            const file = path.join(root, name);
            if (existsSync(file)) return file;
          }
        };

        const dependents = findPackagesBuiltOnVuesho(root);
        // A package linked from outside the site, like one in development, has its own install of its peers, whose
        // copies would hold a state of their own, so the site's `vuesho` and `vue` serve each import of them.
        const dedupe = ["vuesho", "vue"];
        const resolve = {
          ...config.resolve,
          dedupe: [...(config.resolve?.dedupe ?? []), ...dedupe],
        };

        const run = { root, resolve, noExternal: [...dependents.keys()] };
        const isDev = env.command === "serve";

        project = {
          root,
          isDev,
          pagesDir: path.join(root, PAGES_DIR),
          config: evaluateConfig({ ...run, config: find(CONFIG_FILES), isDev }),
          run,
          nitroOptions,
          builtOnVuesho: dependents,
          find,
        };

        // `addBasePath()` of `vuesho/client` has no app to read an option from, so it is a constant of the build, which
        // Vite gives every environment, like `import.meta.env.BASE_URL`.
        return {
          resolve: { dedupe },
          define: {
            "import.meta.env.VUESHO_TRAILING_SLASH": JSON.stringify(options.trailingSlash === true),
          },
        };
      },
      // The one place that follows a change of what the config or the slug module ran: the runs that read the file are
      // dropped, then the outputs that aren't modules are written again, in order. Vite runs this hook once per change
      // and awaits it before it updates the modules, which follow the config through `addWatchFile()` and so read the
      // new evaluation.
      watchChange(file, { event }) {
        const ofConfig = state.getProject().config.invalidate(file);

        state.slug.invalidate(file);
        // Adding or removing the config restarts the server (`hotUpdate`), which would evaluate a removed config here.
        if (!ofConfig || event !== "update") return;
        updating = updating
          .then(collections.update)
          .then(stylesheet.update)
          .then(vitePlugins.update);

        return updating;
      },
      hotUpdate({ type, file, server }) {
        // Adding or removing the config, the theme, its stylesheet or a component of a folder of the components of the
        // pages changes the modules that every page compiled or rendered with, so the server restarts.
        const name = normalizePath(path.relative(state.getProject().root, file));
        const restarts = RESTART_FILES.has(name) || state.components.hasFolder(path.dirname(file));
        if (type === "update" || !restarts) return;

        if (this.environment === server.environments.client) void server.restart();

        return [];
      },
    },
    optionalPeersPlugin(state),
    configModulePlugin(state),
    ...appPlugins(state),
    themePlugin(state),
    ...assetsPlugins(state),
    collections.plugin,
    stylesheet.plugin,
    state.components.plugin,
    codeThemesPlugin(state),
    vaporPlugin(),
    ...markdownPagesPlugins(state),
    customPagesPlugin(state),
    markdownFormPlugin(),
    ...nitroPlugins(state),
    ...vitePlugins.plugins,
  ];
}
