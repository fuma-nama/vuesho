import path from "node:path";
import {
  isCSSRequest,
  normalizePath,
  type DevEnvironment,
  type EnvironmentModuleNode,
  type Plugin,
  type ResolvedConfig,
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
import type { ClientManifest, ModuleFiles } from "./client-build";

const ID = `${PREFIX}assets`;
const CLIENT_BUILD_RUNTIME = resolveBuiltFile("internal/server");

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

async function ensureTransformed(environment: DevEnvironment, id: string) {
  if (!environment.moduleGraph.getModuleById(id)?.transformResult)
    await environment.transformRequest(id);
  return environment.moduleGraph.getModuleById(id);
}

/**
 * Links the modules a page rendered to the files the browser loads for them, as Vite's SSR guide does. Nitro's `?assets`
 * names entries at build time, so it misses the layouts and slots that a theme loads lazily. In development, a page
 * inlines each stylesheet as `<style data-vite-dev-id>`, which Vite's client takes over, as Astro's
 * `astro:dev-css-content-cache` does.
 */
export function assetsPlugins(state: State): Plugin[] {
  const { getProject: use } = state;
  const compiled = new Map<string, string>();
  const inlinedBy = new Map<string, Set<string>>();

  const cssCache: Plugin = {
    name: "vuesho:assets:css",
    apply: "serve",
    // After Vite's plugin of CSS compiles a stylesheet, and before its post plugin turns it into JavaScript
    // (`resolvePlugins()` of Vite).
    transform(code, id) {
      if (this.environment.config.consumer === "server" && isCSSRequest(id)) compiled.set(id, code);
    },
    // A change of a file that Tailwind CSS scans compiles a stylesheet again, through a file-only entry of its graph.
    hotUpdate({ modules }) {
      const { moduleGraph, config } = this.environment;
      if (config.consumer !== "server") return;

      for (const mod of modules) {
        for (const each of [mod, ...mod.importers]) {
          for (const id of (each.id && inlinedBy.get(each.id)) || []) {
            const asset = moduleGraph.getModuleById(id);
            if (asset) moduleGraph.invalidateModule(asset);
          }
        }
      }
    },
  };

  const assets: Plugin = {
    name: "vuesho:assets",
    enforce: "pre",
    generateBundle: {
      // After Vite's plugin of CSS, which gives each chunk its stylesheets.
      order: "post",
      handler(_, bundle) {
        const { config } = this.environment;
        if (config.consumer !== "client") return;

        // The SSR context names no virtual module or module with a query, except a page.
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
        const { root, isDev } = use();
        const { config } = this.environment;
        const app = JSON.stringify(toRootId(config.root, APP_MODULE));

        if (!isDev) {
          return `import manifest from "${BUILD_MODULES}client-manifest";
import privateModules from "${BUILD_MODULES}private";
import { toClientBuild } from ${JSON.stringify(normalizePath(CLIENT_BUILD_RUNTIME))};
export default toClientBuild(manifest, { entry: ${JSON.stringify(toRootId(config.root, CLIENT_ENTRY))}, app: ${app} }, privateModules);
`;
        }

        const module = new URLSearchParams(id.split("?")[1]).get("module");
        if (module === null) {
          // The dots are encoded, since `@vitejs/plugin-vue` takes an id ending with `.vue` for its own.
          return `export default {
  entry: ${JSON.stringify(config.base + (await toDevUrl(root, CLIENT_ENTRY)))},
  app: ${app},
  getModuleFiles: (module) => import(/* @vite-ignore */ ${JSON.stringify(`/@id/__x00__${ID}?module=`)} + encodeURIComponent(module).replaceAll(".", "%2E")).then((mod) => mod.default),
};
`;
        }

        const file = path.resolve(config.root, module);
        const environment = this.environment as DevEnvironment;

        // What loads lazily is linked once it renders (`dynamicDeps`, https://vite.dev/guide/api-environment-instances).
        const imported = new Set<string>();
        const files = new Set([readModuleId(file).file]);
        const seen = new Set<EnvironmentModuleNode>();
        const visit = async (mod: EnvironmentModuleNode | undefined) => {
          if (!mod || seen.has(mod)) return;

          seen.add(mod);
          if (mod.file) files.add(mod.file);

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

        for (const each of files) this.addWatchFile(each);

        const value: ModuleFiles = {
          url: config.base + (await toDevUrl(root, file)),
          css: await Promise.all(
            css.map(async (style) => {
              let inlining = inlinedBy.get(style);
              if (!inlining) {
                inlining = new Set();
                inlinedBy.set(style, inlining);
              }
              inlining.add(id);

              await ensureTransformed(environment, style);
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
