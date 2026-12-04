import path from "node:path";
import vue, { type Options as VueOptions } from "@vitejs/plugin-vue";
import type { DevEnvironment, Plugin, Rolldown, UserConfig } from "vite";
import { PAGE_CHUNKS } from "../assets/client-build";
import { readModuleId } from "../content/module-id";
import { PAGE_QUERY } from "../custom-pages/define-page";
import { COMPONENTS_DIR } from "../markdown/page-components";
import { listScannedPages } from "../custom-pages/vite";
import { RELOAD_EVENT } from "../server/dev-events";
import { mergeLayers } from "../site/merge";
import { resolveBuiltFile, OWN_MANIFEST, scanVueshoPackages } from "./deps";
import { scanPattern, type State } from "./state";
import { listScannedThemes } from "./theme";

export const CLIENT_ENTRY = resolveBuiltFile("entry-client");
export const APP_MODULE = resolveBuiltFile("site-app");
export const SERVER_ENTRY = resolveBuiltFile("entry-server");
const DEFAULT_THEME = path.join(path.dirname(OWN_MANIFEST), "dist/theme/default.js");

const PAGE_CHUNK_NAMES = `${PAGE_CHUNKS}[name]-[hash].js`;

type RenderBuiltUrl = NonNullable<NonNullable<UserConfig["experimental"]>["renderBuiltUrl"]>;

export function appPlugins(state: State): Plugin[] {
  const { getProject: use } = state;
  let client: DevEnvironment | undefined;
  let isPage = new Set<string>();
  let ofApp = new Set<string>();
  let ofPages = new Set<string>();

  const app: Plugin = {
    name: "vuesho:app",
    enforce: "pre",
    async config(config, { command }) {
      const project = use();
      const { root, builtOnVuesho } = project;
      const ofVuesho = [...builtOnVuesho.keys()];
      const pages = command === "build" ? await project.config.listPages() : [];
      isPage = new Set(pages);

      // The server serves the chunks of the pages from the folder of each page, so they import one another by a relative
      // URL, which Vite also gives to the preloads of an `import()` (https://vite.dev/guide/build#advanced-base-options).
      const site = config.experimental?.renderBuiltUrl;
      const renderBuiltUrl: RenderBuiltUrl = (filename, context) => {
        const betweenPages =
          context.hostType === "js" &&
          !context.ssr &&
          context.hostId.startsWith(PAGE_CHUNKS) &&
          filename.startsWith(PAGE_CHUNKS);

        return betweenPages ? { relative: true } : site?.(filename, context);
      };

      // A dependency that Vite finds while a page loads reloads the page, so every module of the app is scanned first.
      let scanned: string[] | undefined;

      if (command === "serve") {
        // A config the build can't evaluate fails where the site reads it.
        const collections = await project.config.getCollections().catch(() => []);
        scanned = [
          ...(await listScannedThemes(state)),
          ...(await listScannedPages(project)),
          scanPattern(root, CLIENT_ENTRY),
          scanPattern(root, DEFAULT_THEME),
          `${scanPattern(root, path.join(root, COMPONENTS_DIR))}/*`,
        ];

        for (const { pages } of collections) {
          if (pages?.components) scanned.push(`${scanPattern(root, pages.components)}/*`);
        }
      }

      const input: Record<string, string> = { "entry-client": CLIENT_ENTRY };

      for (const page of pages) {
        const file = readModuleId(page).file;
        const name = path.basename(file, path.extname(file));
        let key = name;
        for (let i = 2; key in input; i++) key = `${name}${i}`;
        input[key] = page;
      }

      return {
        // The gzip size of every file costs seconds on a large site.
        build: { reportCompressedSize: config.build?.reportCompressedSize ?? false },
        ...(command === "build" && { experimental: { renderBuiltUrl } }),
        environments: {
          client: {
            build: {
              rolldownOptions: {
                // By name, since Nitro's `config` hook returns the input it read, which Vite's merge would add to a
                // list again.
                input,
                preserveEntrySignatures: "exports-only",
              },
            },
          },
          ssr: { build: { rolldownOptions: { input: SERVER_ENTRY } } },
        },
        // The packages import the virtual modules of the plugin. Reka UI is bundled since Node would resolve its 694 modules
        // again for each page that the generation imports.
        ssr: { noExternal: ["vuesho", ...ofVuesho, "reka-ui"] },
        optimizeDeps: {
          exclude: ["vuesho", ...ofVuesho],
          ...(scanned && {
            rolldownOptions: {
              plugins: [
                scanVueshoPackages(new Map([["vuesho", root], ...builtOnVuesho]), () => client),
              ],
              // The browser never runs what the server imports lazily, like the highlighter of `highlightCode()`.
              transform: { define: { "import.meta.env.SSR": "false" } },
            },
          }),
          entries: scanned ?? [],
          include: ["vue"],
        },
      };
    },
    buildEnd() {
      if (this.environment.config.consumer !== "client" || isPage.size === 0) return;

      const infos = new Map<string, Rolldown.ModuleInfo>();
      const appEntries: string[] = [];
      const pageEntries: string[] = [];

      for (const id of this.getModuleIds()) {
        const info = this.getModuleInfo(id);
        if (!info) continue;

        infos.set(id, info);
        if (!info.isEntry) continue;
        if (isPage.has(id)) pageEntries.push(id);
        else appEntries.push(id);
      }

      const collectLoaded = (roots: string[]) => {
        const seen = new Set<string>();

        for (let id = roots.pop(); id !== undefined; id = roots.pop()) {
          if (seen.has(id)) continue;

          seen.add(id);

          const info = infos.get(id);
          if (info) roots.push(...info.importedIds, ...info.dynamicallyImportedIds);
        }

        return seen;
      };

      ofApp = collectLoaded(appEntries);
      ofPages = collectLoaded(pageEntries);
    },
    outputOptions(options) {
      if (this.environment.config.consumer !== "client" || isPage.size === 0) return;

      const resolveChunkName = (
        option: Rolldown.OutputOptions["chunkFileNames"],
        chunk: Rolldown.PreRenderedChunk,
      ) => (typeof option === "function" ? option(chunk) : (option ?? "[name]-[hash].js"));

      const { entryFileNames, chunkFileNames } = options;

      return {
        ...options,
        entryFileNames(chunk) {
          const isPageChunk = chunk.facadeModuleId !== null && isPage.has(chunk.facadeModuleId);
          return isPageChunk ? PAGE_CHUNK_NAMES : resolveChunkName(entryFileNames, chunk);
        },
        // Rolldown calls this hook before `buildEnd`, and names the chunks after it.
        chunkFileNames(chunk) {
          const ofPagesOnly =
            chunk.moduleIds.some((id) => ofPages.has(id)) &&
            !chunk.moduleIds.some((id) => ofApp.has(id));
          return ofPagesOnly ? PAGE_CHUNK_NAMES : resolveChunkName(chunkFileNames, chunk);
        },
      };
    },
    configureServer(server) {
      client = server.environments.client;

      for (const environment of Object.values(server.environments)) {
        if (environment === client) continue;
        environment.hot.on(RELOAD_EVENT, () => client!.hot.send({ type: "full-reload" }));
      }
    },
    hotUpdate({ type, file, modules, server }) {
      if (this.environment.name !== "ssr") return;

      // A module that only the server has changed, like the config, so the browser reloads, as Vite's SSR guide does.
      // Nitro reloads for every server environment but `ssr`. A file that Tailwind CSS scans is watched, which gives it
      // an entry without an id in each graph.
      if (type !== "update" || !modules.some((mod) => mod.id !== null)) return;

      for (const mod of server.environments.client.moduleGraph.getModulesByFile(file) ?? []) {
        if (mod.id !== null) return;
      }

      server.environments.client.hot.send({ type: "full-reload" });
    },
  };

  const own: VueOptions = {
    // The options of a custom page are a module of its `.vue` file, which only `exclude` keeps from the plugin.
    include: [/\.vue$/],
    exclude: [new RegExp(`[?&]${PAGE_QUERY}\\b`)],
  };

  return [vue(mergeLayers<VueOptions>([own, state.options.vue], { joinLists: true })), app];
}
