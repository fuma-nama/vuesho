import path from "node:path";
import {
  isCSSRequest,
  normalizePath,
  type DevEnvironment,
  type EnvironmentModuleNode,
  type Plugin,
  type ResolvedConfig,
  type ViteDevServer,
} from "vite";
import { PAGE_MODULE, readModuleId } from "../content/module-id";
import { VueshoError } from "../site/error";
import { APP_MODULE, CLIENT_ENTRY } from "../vite/app";
import { resolveBuiltFile } from "../vite/deps";
import {
  BUILD_MODULES,
  toDevUrl,
  toRootId,
  PREFIX,
  toValueModule,
  type State,
} from "../vite/state";
import { getStylesheet } from "../vite/theme";
import type { ClientManifest, ModuleFiles } from "./client-build";

const ID = `${PREFIX}assets`;
// The server's runtime of the client build, loaded by path like the other files of the Vite plugin.
const CLIENT_BUILD_RUNTIME = resolveBuiltFile("internal/server");

/**
 * The URL of a file of the browser build in a page's HTML. The server renders every page from one manifest, so no file
 * hosts the link, as with Nitro's `?assets`, and a relative or runtime URL can't be written, as Vite fails them for HTML.
 */
function resolveBuiltUrl({ base, experimental }: ResolvedConfig, file: string): string {
  const url = experimental.renderBuiltUrl?.(file, {
    type: "asset",
    hostId: "",
    hostType: "html",
    ssr: false,
  });
  if (typeof url === "object" && (url.relative || url.runtime !== undefined)) {
    throw new VueshoError(
      `\`experimental.renderBuiltUrl\` of the Vite config gave ${JSON.stringify(url)} for ${file}, which a page links from its HTML: return a URL as a string, or nothing for \`base\` and the file name.`,
    );
  }

  return typeof url === "string" && url ? url : base + file;
}

/** The module of `id`, transformed, since an edit leaves an invalidated module without its transform until it runs. */
async function ensureTransformed(environment: DevEnvironment, id: string) {
  if (!environment.moduleGraph.getModuleById(id)?.transformResult)
    await environment.transformRequest(id);
  return environment.moduleGraph.getModuleById(id);
}

/**
 * `virtual:vuesho/assets`, which links the modules a page rendered to the files the browser loads for them, as Vite's
 * SSR guide registers modules at render time. Nitro's `?assets` names entries at build time, so it misses the lazy
 * layouts and slots a theme renders, and the server serves the chunks a build keeps out of its public output.
 *
 * - In a build, the browser's environment makes the manifest of its chunks, which the server imports as a module of the
 *   build, with the chunks the build keeps out of its public output once the pages are generated (`vite/nitro.ts`).
 * - In development, `virtual:vuesho/assets?module=…` gives the stylesheets of a module from the graph of the server's
 *   environment, with their CSS as the browser's environment compiles it, which a page inlines as
 *   `<style data-vite-dev-id>`: Vite's client takes over such a style, and updates it when the module of the style
 *   changes, as Astro's `astro:dev-css-content-cache` does.
 */
export function assetsPlugins(state: State): Plugin[] {
  const { getProject: use } = state;
  let server: ViteDevServer | undefined;
  /** The CSS of each stylesheet that the browser's environment compiled in development, by the id of its module. */
  const compiled = new Map<string, string>();
  /** The modules of `virtual:vuesho/assets?module=…` that inline each stylesheet, with their environment. */
  const inlinedBy = new Map<string, Map<string, DevEnvironment>>();

  const cssCache: Plugin = {
    name: "vuesho:assets:css",
    apply: "serve",
    configureServer(devServer) {
      server = devServer;
    },
    // In the normal order, after Vite's plugin of CSS compiles a stylesheet, and before its post plugin writes it as
    // JavaScript (`resolvePlugins()` of Vite).
    transform(code, id) {
      if (this.environment.name === "client" && isCSSRequest(id)) compiled.set(id, code);
    },
    // A file that a stylesheet read in the browser's environment changed, like a source of the classes of Tailwind CSS
    // or the stylesheet itself, so the modules that inline it load again.
    hotUpdate({ modules }) {
      if (this.environment.name !== "client") return;

      for (const mod of modules) {
        for (const each of [mod, ...mod.importers]) {
          const inlining = each.id ? inlinedBy.get(each.id) : undefined;

          for (const [id, environment] of inlining ?? []) {
            const asset = environment.moduleGraph.getModuleById(id);
            if (asset) environment.moduleGraph.invalidateModule(asset);
          }
        }
      }
    },
  };

  const assets: Plugin = {
    name: "vuesho:assets",
    enforce: "pre",
    generateBundle: {
      // After Vite's plugin of CSS, which gives each chunk its stylesheets and removes the chunks of CSS only.
      order: "post",
      handler(_, bundle) {
        const { config } = this.environment;
        if (config.consumer !== "client") return;

        // The manifest of the browser build, from the metadata of its bundle
        // (https://vite.dev/guide/api-plugin#output-bundle-metadata). The SSR context never names a virtual module or
        // one with a query, like the style of a component, so they are left out, except a page, whose module has the
        // query of its collection.
        const files = Object.values(bundle);
        const chunks = files.filter((file) => file.type === "chunk");
        const index = new Map(chunks.map((chunk, i) => [chunk.fileName, i]));
        const manifest: ClientManifest = { chunks: [], modules: {}, css: [] };

        for (const [i, chunk] of chunks.entries()) {
          const css = [...(chunk.viteMetadata?.importedCss ?? [])].map((file) =>
            resolveBuiltUrl(config, file),
          );
          manifest.chunks.push([
            resolveBuiltUrl(config, chunk.fileName),
            css,
            chunk.imports.flatMap((file) => index.get(file) ?? []),
            chunk.dynamicImports.flatMap((file) => index.get(file) ?? []),
            chunk.exports.includes("default"),
          ]);

          for (const id of chunk.moduleIds) {
            if (!id.startsWith("\0") && (!id.includes("?") || PAGE_MODULE.test(id))) {
              manifest.modules[toRootId(config.root, id)] = i;
            }
          }
        }

        // A build that doesn't split its CSS has one stylesheet, which every page loads.
        if (!config.build.cssCodeSplit) {
          for (const file of files) {
            if (file.type === "asset" && file.fileName.endsWith(".css")) {
              manifest.css.push(resolveBuiltUrl(config, file.fileName));
            }
          }
        }

        state.buildModules.set("client-manifest", toValueModule(manifest));
      },
    },
    resolveId: { filter: { id: new RegExp(`^${ID}(\\?.*)?$`) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: new RegExp(`^\\0${ID}(\\?.*)?$`) },
      async handler(id) {
        const project = use();
        const { root, isDev } = project;
        const { config } = this.environment;
        const app = toRootId(config.root, APP_MODULE);

        if (!isDev) {
          return `import manifest from "${BUILD_MODULES}client-manifest";
import privateModules from "${BUILD_MODULES}private";
import { toClientBuild } from ${JSON.stringify(normalizePath(CLIENT_BUILD_RUNTIME))};
export default toClientBuild(manifest, { entry: ${JSON.stringify(toRootId(config.root, CLIENT_ENTRY))}, app: ${JSON.stringify(app)} }, privateModules);
`;
        }

        const module = new URLSearchParams(id.split("?")[1]).get("module");
        if (module === null) {
          // The runner imports a virtual module by its URL (https://vite.dev/guide/api-plugin#virtual-modules-convention),
          // with the dots of the name encoded, since `@vitejs/plugin-vue` takes an id ending with `.vue`.
          return `export default {
  entry: ${JSON.stringify(config.base + (await toDevUrl(root, CLIENT_ENTRY)))},
  app: ${JSON.stringify(app)},
  getModuleFiles: (module) => import(/* @vite-ignore */ ${JSON.stringify(`/@id/__x00__${ID}?module=`)} + encodeURIComponent(module).replaceAll(".", "%2E")).then((mod) => mod.default),
};
`;
        }

        const file = path.resolve(config.root, module);
        const environment = this.environment as DevEnvironment;
        const client = server!.environments.client;

        // The stylesheets that the module imports statically in the server's environment, which the browser build puts
        // in the chunks of the module and its imports. An import is static when it is in `deps` of the transform and
        // not in its `dynamicDeps` (https://vite.dev/guide/api-environment-instances), since what loads lazily is
        // linked once it renders. A stylesheet imported for its URL or text styles no page.
        const imported = new Set<string>();
        const files = new Set([readModuleId(file).file]);
        const seen = new Set<EnvironmentModuleNode>();
        const visit = async (mod: EnvironmentModuleNode | undefined) => {
          if (!mod || seen.has(mod)) return;

          seen.add(mod);
          if (mod.file) files.add(mod.file);

          // The URLs of the graph of the dependencies of the transform, without the prefix of a virtual module or a
          // timestamp.
          const deps = new Set<string>();

          for (const url of mod.transformResult?.deps ?? []) {
            const id = url.startsWith("/@id/") ? url.slice(5).replace("__x00__", "\0") : url;
            const withoutTimestamp = id.replace(
              /([?&])t=\d+(&|$)/,
              (_, before: string, after: string) => (after ? before : ""),
            );
            deps.add(withoutTimestamp.replace(/[?&]$/, ""));
          }

          for (const next of mod.importedModules) {
            if (!next.id || !deps.has(next.url)) continue;
            if (!isCSSRequest(next.id)) await visit(await ensureTransformed(environment, next.id));
            else if (!/[?&](?:url|inline|raw)\b/.test(next.id)) imported.add(next.id);
          }
        };

        await visit(await ensureTransformed(environment, file));
        const css = [...imported];

        // The styles of the app start with the site's stylesheet, which only the browser's environment imports
        // (`vite/theme.ts`).
        if (module === app) {
          const style = await client.pluginContainer.resolveId(
            getStylesheet(project),
            path.join(root, "index.html"),
          );
          if (style) css.unshift(style.id);
        }

        // The module is never stale: a change of a file of its graph loads it again, and so does a change of a file that
        // one of its stylesheets read (`hotUpdate`).
        for (const each of files) this.addWatchFile(each);

        const value: ModuleFiles = {
          url: config.base + (await toDevUrl(root, file)),
          css: await Promise.all(
            css.map(async (style) => {
              let inlining = inlinedBy.get(style);
              if (!inlining) {
                inlining = new Map();
                inlinedBy.set(style, inlining);
              }
              inlining.set(id, environment);

              // The CSS of a style in the map is stale until it compiles again, as the browser requests it.
              await client.transformRequest(`/${await toDevUrl(root, style)}`);
              return { id: style, content: compiled.get(style) ?? "" };
            }),
          ),
          js: [],
        };

        return toValueModule(value);
      },
    },
  };

  return [assets, cssCache];
}
