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
// The theme of a site without its own.
const DEFAULT_THEME = path.join(path.dirname(OWN_MANIFEST), "dist/theme/default.js");

const PAGE_CHUNK_NAMES = `${PAGE_CHUNKS}[name]-[hash].js`;

type RenderBuiltUrl = NonNullable<NonNullable<UserConfig["experimental"]>["renderBuiltUrl"]>;

/** The app and the server as entries of their builds, each page an entry of the browser, and Vite's optimizer. */
export function appPlugins(state: State): Plugin[] {
  const { getProject: use } = state;
  let client: DevEnvironment | undefined;
  let isPage = new Set<string>();
  // The modules that the entries load, statically or with `import()`: the entries that aren't pages, and the pages.
  let ofApp = new Set<string>();
  let ofPages = new Set<string>();

  const app: Plugin = {
    name: "vuesho:app",
    enforce: "pre",
    async config(config, { command }) {
      const project = use();
      const { root, builtOnVuesho } = project;
      const ofVuesho = [...builtOnVuesho.keys()];
      // Each page is an entry, which the browser imports by its URL, so the app has no list of pages.
      const pages = command === "build" ? await project.config.listPages() : [];
      isPage = new Set(pages);

      // A chunk of `PAGE_CHUNKS` imports one of the folder by a relative URL, which resolves in the folder of a page
      // where the server serves it, and Vite preloads the chunks an `import()` loads from the URL of the importing chunk
      // with `{ relative: true }` (https://vite.dev/guide/build#advanced-base-options). Every other file keeps the URL
      // of the site's own hook, which Vite reads as it resolves the config.
      const site = config.experimental?.renderBuiltUrl;
      // A chunk of the pages imports another one of the pages by a relative URL.
      const renderBuiltUrl: RenderBuiltUrl = (filename, context) => {
        const betweenPages =
          context.hostType === "js" &&
          !context.ssr &&
          context.hostId.startsWith(PAGE_CHUNKS) &&
          filename.startsWith(PAGE_CHUNKS);

        return betweenPages ? { relative: true } : site?.(filename, context);
      };

      // The files that Vite scans for dependencies in development, as patterns of `optimizeDeps.entries`: the app, the
      // default theme, the themes, the custom pages, the folders of the components of the pages, and what they import
      // from Vuesho and the packages built on it. Dependencies are pre-bundled from the start, since one found while a
      // page loads reloads the page.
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

      // The entries of the browser: the app, and each page, the module of a file in a collection, named with its query,
      // and the entry is named after the file. The modules of a file in two collections are two entries, numbered like
      // two files of the same name.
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
                // list again. The names are those Rolldown gives a list: the file's, numbered when two are alike.
                input,
                // A page is imported for its exports: its component and the components of its table of contents.
                preserveEntrySignatures: "exports-only",
              },
            },
          },
          ssr: { build: { rolldownOptions: { input: SERVER_ENTRY } } },
        },
        // The package and those built on it import the virtual modules of the plugin.
        // Reka UI is bundled too: as 694 modules of `node_modules`, Node would walk them all again for each page the
        // generation imports. A copy that a dependency left external imports would share its contexts, which Reka keys
        // by its version in the global symbol registry (`createRekaContext()`).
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

      // The name the site's options give a chunk.
      const resolveChunkName = (
        option: Rolldown.OutputOptions["chunkFileNames"],
        chunk: Rolldown.PreRenderedChunk,
      ) => (typeof option === "function" ? option(chunk) : (option ?? "[name]-[hash].js"));

      const { entryFileNames, chunkFileNames } = options;

      return {
        ...options,
        // A page is in a folder of its own, so the build can keep the chunk of a page that only the server renders out
        // of its public output.
        entryFileNames(chunk) {
          const isPageChunk = chunk.facadeModuleId !== null && isPage.has(chunk.facadeModuleId);
          return isPageChunk ? PAGE_CHUNK_NAMES : resolveChunkName(entryFileNames, chunk);
        },
        // A chunk that only pages load, like a component of two pages, is in their folder, so the build can keep it out of
        // its public output with them. Rolldown calls this hook before `buildEnd`, and names the chunks after it.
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

      // The server sends `RELOAD_EVENT` through the HMR channel of its runner, like for `invalidateLoader()`.
      for (const environment of Object.values(server.environments)) {
        if (environment === client) continue;
        environment.hot.on(RELOAD_EVENT, () => client!.hot.send({ type: "full-reload" }));
      }
    },
    hotUpdate({ type, file, modules, server }) {
      if (this.environment.name !== "ssr") return;

      // A module that the server renders with and the browser doesn't have changed, like the config, frontmatter or a
      // `meta.json`, so the browser reloads, as Vite's SSR guide does. Nitro reloads for such a module of every server
      // environment but `ssr`, where Vuesho renders.
      if (type !== "update" || modules.length === 0) return;

      // A file that a plugin only watches, like a source of the classes of Tailwind CSS, is an entry without an id
      // (`createFileOnlyEntry()` of Vite), which no module of the browser runs.
      let ofClient = false;
      for (const mod of server.environments.client.moduleGraph.getModulesByFile(file) ?? []) {
        if (mod.id !== null) ofClient = true;
      }

      if (!ofClient) server.environments.client.hot.send({ type: "full-reload" });
    },
  };

  // `@vitejs/plugin-vue` for the `.vue` files of the site. The UI of Vuesho and of the packages built on it ships
  // compiled.
  const own: VueOptions = {
    // Only the exclude of the plugin keeps it off a module of a `.vue` file that isn't its component, like the options
    // of a custom page.
    include: [/\.vue$/],
    exclude: [new RegExp(`[?&]${PAGE_QUERY}\\b`)],
  };

  return [vue(mergeLayers<VueOptions>([own, state.options.vue], { joinLists: true })), app];
}
