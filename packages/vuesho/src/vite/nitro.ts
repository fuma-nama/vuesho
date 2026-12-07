import { realpathSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { isBuiltin } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exactRegex, prefixRegex } from "@rolldown/pluginutils";
import { normalizeRouteRules } from "h3/rules";
import type { NitroConfig, NitroModule, NitroOptions, NormalizedRouteRules } from "nitro/types";
import { nitro as nitroPlugin } from "nitro/vite";
import {
  createFilter,
  normalizePath,
  searchForWorkspaceRoot,
  type ConfigEnv,
  type Plugin,
  type Rolldown,
} from "vite";
import { PAGE_CHUNKS } from "../assets/client-build";
import { toPageDataPatterns } from "../pages/app-data";
import { applyTrailingSlash, splitPath } from "../routes/paths";
import type { RouteRules } from "../routes/routes";
import type { Negotiation } from "../server/build";
import {
  getBuildModuleCode,
  generate,
  NITRO_RUNTIME,
  describeNitroUnavailable,
} from "../server/generate";
import { VueshoError } from "../site/error";
import { mergeLayers } from "../site/merge";
import { SERVER_ENTRY } from "./app";
import type { BuildPlugins } from "./config";
import { resolveBuiltFile, findInstalledFolder, OWN_MANIFEST, parsePackageName } from "./deps";
import { ON_CLOUDFLARE, ON_CLOUDFLARE_WORKERS, ON_NETLIFY, ON_VERCEL } from "../host-presets";
import { applyGeneratedFiles, applyNegotiations, writeNetlifyEdgeFunctions } from "./host-config";
import {
  copyServerFiles,
  listServerFiles,
  SERVER_FILES_MODULE,
  SERVER_ROOT,
  type ServerFiles,
} from "./server-files";
import { BUILD_MODULES, isServerBuild, toValueModule, type State } from "./state";

export interface ServerNitroOptions {
  routeRules: RouteRules;
  static: boolean;
  preset: string;
  redirects?: Record<string, string>;
}

export interface Build {
  server?: string;
  serverDir?: string;
  externals: Map<string, string>;
  // Nitro keeps these apart from the options of its presets only in a private field.
  viteNitro?: NitroConfig;
  plugins?: BuildPlugins["nitro"];
  varies?: readonly string[];
  nitroImports: Map<string, Set<string>>;
  serverFiles?: ServerFiles;
}

// As `setupNitroContext()` of `nitro/vite` loads them, with the `.env` files of the site.
export async function loadNitroOptions(
  root: string,
  { command, mode }: ConfigEnv,
  nitro: NitroConfig | undefined,
): Promise<NitroOptions> {
  const { loadOptions } = await import("nitro/builder");
  const env = [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`];

  return loadOptions(
    { dev: command === "serve", builder: "vite", rootDir: root, ...nitro },
    { dotenv: { fileName: env } },
  );
}

type StaticRule = "redirect" | "headers" | "proxy" | "cors";

// As `_presets.mjs` of Nitro writes them for each host.
function listKeptRules(preset: string): ReadonlySet<StaticRule> {
  if (ON_VERCEL.has(preset)) return new Set(["redirect", "headers", "proxy", "cors"]);
  if (ON_CLOUDFLARE_WORKERS.has(preset)) return new Set(["headers", "cors"]);
  if (ON_NETLIFY.has(preset) || ON_CLOUDFLARE.has(preset)) {
    return new Set(["redirect", "headers", "cors"]);
  }
  return new Set();
}

function readServerNitroOptions(options: NitroOptions): ServerNitroOptions {
  const routeRules: Record<string, { prerender: boolean }> = {};
  for (const [pattern, rule] of Object.entries(options.routeRules)) {
    if (typeof rule?.prerender === "boolean") routeRules[pattern] = { prerender: rule.prerender };
  }

  return {
    routeRules,
    static: options.static === true && !options.dev,
    preset: options.preset,
  };
}

type Options = Record<string, unknown>;

const isObject = (value: unknown): value is Options =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

export function mergePluginOptions(
  options: object,
  plugins: BuildPlugins["nitro"],
  site: readonly object[],
): void {
  const joined = mergeLayers<Options>(
    plugins.map(({ options: own }) => own as Options),
    { joinLists: true },
  );

  const mergeInto = (target: Options, source: Options, own: Options[]) => {
    for (const [key, value] of Object.entries(source)) {
      const set: unknown[] = [];
      for (const each of own) {
        if (each[key] !== undefined) set.push(each[key]);
      }

      if (isObject(value)) {
        if (set.some((each) => !isObject(each))) continue;
        if (!isObject(target[key])) target[key] = {};
        mergeInto(target[key] as Options, value, set as Options[]);
        continue;
      }

      if (set.length > 0) continue;

      if (Array.isArray(value)) {
        const current = target[key];
        const joined = new Set(Array.isArray(current) ? current : []);
        for (const each of value) joined.add(each);
        target[key] = [...joined];
      } else {
        target[key] = value;
      }
    }
  };

  mergeInto(options as Options, joined, site as Options[]);
}

// Nitro normalizes the rules before a module runs, and its `runtimeConfig` holds the same object.
function addPluginRules(options: NitroOptions, plugins: BuildPlugins["nitro"]): void {
  const own: BuildPlugins["nitro"] = [];

  for (const { plugin, options: config } of plugins) {
    const { routeRules } = config as NitroConfig;
    if (routeRules) own.push({ plugin, options: { routeRules: normalizeRouteRules(routeRules) } });
  }

  const rules = { routeRules: options.routeRules };
  mergePluginOptions(rules, own, [rules]);
}

export function createBuildModule(build: Build, modules: State["buildModules"]): NitroModule {
  return {
    name: "vuesho:build",
    setup(nitro) {
      const { options } = nitro;
      // Nitro's prerenderer never runs, so only `autoSubfolderIndex` of its options counts.
      const sources: [string, NitroConfig][] = [
        ["the `nitro` options of the Vite config", build.viteNitro ?? {}],
        ...options.layers.map((layer): [string, NitroConfig] => [
          layer.configFile
            ? path.relative(options.rootDir, layer.configFile)
            : "the config of Nitro",
          layer.config,
        ]),
        ...(build.plugins ?? []).map(({ plugin, options: own }): [string, NitroConfig] => [
          `\`nitro\` of the plugin "${plugin}"`,
          own,
        ]),
      ];

      for (const [source, config] of sources) {
        const keys = Object.keys(config.prerender ?? {}).filter(
          (key) => key !== "autoSubfolderIndex",
        );
        if (keys.length === 0) continue;

        const many = keys.length > 1;

        throw new VueshoError(
          `${keys.map((key) => `\`prerender.${key}\``).join(", ")} of Nitro, in ${source}, ${many ? "are" : "is"} not read by Vuesho: the build generates the files of the site itself, every page and route that renders \`static\`, and fails on one that fails. To generate another path, give its route \`render: "static"\`, or add a route rule like \`routeRules: { "/feed.xml": { prerender: true } }\`; to render a path on demand, a rule like \`routeRules: { "/internal/**": { prerender: false } }\`. Remove ${many ? "these options" : "the option"}.`,
        );
      }

      addPluginRules(options, build.plugins ?? []);

      const serverOptions = readServerNitroOptions(options);
      // Nitro's static handler answers before the site, so a server preset would serve `x.html` at `/x.html` too.
      // Nitro's default is in the resolved options.
      let subfolderIndex = !serverOptions.static;

      for (const [, config] of sources) {
        const own = config.prerender?.autoSubfolderIndex;
        if (own === undefined) continue;
        subfolderIndex = own;
        break;
      }

      const rules = options.routeRules as Record<string, NormalizedRouteRules>;
      for (const [key, rule] of Object.entries(rules)) {
        if (rule?.cache === undefined) continue;
        const method = /^[A-Z]+ (?=\/)/.exec(key)?.[0] ?? "";
        for (const pattern of toPageDataPatterns(key.slice(method.length))) {
          const own = rules[method + pattern];
          if (own?.cache === undefined) rules[method + pattern] = { ...own, cache: rule.cache };
        }
      }

      // Nitro's cache keeps no response whose `Vary` names a header outside its key (`hasUnkeyedVary` of ocache).
      const varied = build.varies?.length ? Object.entries(rules) : [];

      for (const [key, rule] of varied) {
        const cache = rule?.cache;
        if (!cache) continue;

        const varies = new Set<string>();
        for (const name of cache.varies ?? []) varies.add(name.toLowerCase());
        for (const name of build.varies!) varies.add(name.toLowerCase());
        rules[key] = { ...rules[key], cache: { ...cache, varies: [...varies] } };
      }

      if (serverOptions.static) {
        const kept = listKeptRules(options.preset);
        const redirects: Record<string, string> = {};
        const lost: string[] = [];

        for (const [, config] of sources) {
          for (const [pattern, rule] of Object.entries(config.routeRules ?? {})) {
            for (const name of ["headers", "proxy", "cors"] as const) {
              if (rule[name] && !kept.has(name)) lost.push(`the \`${name}\` of "${pattern}"`);
            }

            const { redirect } = rule;
            if (!redirect || kept.has("redirect")) continue;

            if (/[*:]|^[A-Z]+ /.test(pattern)) {
              lost.push(`the \`redirect\` of "${pattern}"`);
            } else {
              redirects[pattern] = typeof redirect === "string" ? redirect : (redirect.to ?? "/");
            }
          }
        }

        if (lost.length > 0) {
          const host =
            kept.size === 0
              ? "its host reads none of Nitro's route rules"
              : "the files that Nitro writes for its host keep only some of its route rules";

          nitro.logger.warn(
            `The output is static, and ${host}, so no file keeps ${lost.join(", ")}: set them in the config of the host. A redirect of an exact path is written as a page that redirects.`,
          );
        }

        if (Object.keys(redirects).length > 0) serverOptions.redirects = redirects;
      }

      modules.set("nitro-options", toValueModule(serverOptions));

      modules.set("files", "");
      if (options.dev) return;

      const chunksPattern = `/${PAGE_CHUNKS}**`;
      rules[chunksPattern] ??= {};

      const chunks = rules[chunksPattern];
      if (chunks.headers !== false && !chunks.headers?.["cache-control"]) {
        chunks.headers = {
          ...chunks.headers,
          "cache-control": "public, max-age=31536000, immutable",
        };
      }

      if (options.serveStatic) options.plugins.push(resolveBuiltFile("static-files"));

      const plugins = (build.plugins ?? []).map(({ plugin, options: own }) => {
        const { routeRules: _, ...rest } = own as NitroConfig;
        return { plugin, options: rest };
      });

      mergePluginOptions(options, plugins, [
        build.viteNitro ?? {},
        ...options.layers.map((layer) => layer.config),
      ]);

      // The routes that Nitro's prerenderer would prerender, like `/` of `github-pages`, are cleared.
      options.prerender.crawlLinks = false;
      nitro.hooks.hook("prerender:routes", (routes) => routes.clear());

      let negotiations: Negotiation[] = [];

      if (ON_NETLIFY.has(options.preset)) {
        nitro.hooks.hook("compiled", () =>
          writeNetlifyEdgeFunctions(options.rootDir, negotiations),
        );
      }

      nitro.hooks.hook("vite:compile:before", async () => {
        if (!build.server || !build.serverDir) {
          throw new VueshoError("The server of the site was not built.");
        }

        const started = performance.now();

        modules.set("private", toValueModule({}));

        const result = await generate({
          server: build.server,
          serverDir: build.serverDir,
          output: path.resolve(options.output.publicDir),
          subfolderIndex,
          externals: build.externals,
          nitroImports: build.nitroImports,
          modules,
        });

        let lazy = "";

        for (const [i, { file, code }] of result.modules.entries()) {
          modules.set(`private/${i}`, toValueModule(code));
          lazy += `  ${JSON.stringify(file)}: () => import("${BUILD_MODULES}private/${i}").then((mod) => mod.default),\n`;
        }

        modules.set("private", `export default {\n${lazy}};\n`);

        negotiations = result.negotiated;
        modules.set("negotiations", toValueModule(negotiations));

        const pages: Record<string, string> = {};
        for (const { file, path, type } of result.generated) {
          if (type.includes("html")) pages[file] = path;
        }

        modules.set("generated-pages", toValueModule(pages));
        applyNegotiations(nitro, negotiations);
        await applyGeneratedFiles(nitro, result.generated);
        nitro.logger.success(
          `Generated ${result.paths.length} files in ${Math.round(performance.now() - started)} ms`,
        );

        // Node reads the files from the server's output, and Cloudflare Workers from their modules, under the folder
        // where they start (https://developers.cloudflare.com/workers/runtime-apis/nodejs/process/), which Wrangler
        // uploads by its `rules` (https://developers.cloudflare.com/workers/wrangler/bundling/).
        const onWorkers = ON_CLOUDFLARE_WORKERS.has(options.preset);
        if (!options.node && !onWorkers) return;

        const own = await listServerFiles(options.rootDir, result.serverFiles);
        if (own.files.length === 0 && own.folders.length === 0) return;

        build.serverFiles = own;
        if (options.node) modules.set("files", SERVER_FILES_MODULE);

        if (onWorkers) {
          // A Worker reads the files from the folder where it starts, so they can't be above it.
          if (own.root) {
            const outside = [...own.files, ...own.folders].find(
              (file) => file !== own.root && !file.startsWith(`${own.root}/`),
            )!;
            throw new VueshoError(
              `The server reads "${path.join(own.base, outside)}", outside the root, which a Cloudflare Worker can't hold: move the file into the project.`,
            );
          }
          options.cloudflare ??= {};
          options.cloudflare.wrangler ??= {};
          options.cloudflare.wrangler.rules = [
            ...(options.cloudflare.wrangler.rules ?? []),
            { type: "Data", globs: own.files },
          ];
        }
        nitro.logger.success(
          `Gave the server ${own.files.length} files and ${own.folders.length} folders of the project`,
        );
      });
    },
  };
}

// Vue's runtime. Not every package of `@vue/`, since the `module` field of some, like `@vue/compiler-sfc`, names a
// build for the browser.
const VUE_PACKAGES = [
  "vue",
  "@vue/runtime-dom",
  "@vue/runtime-core",
  "@vue/reactivity",
  "@vue/shared",
  "@vue/server-renderer",
];

const BARE = /^(?![./\0#~]|[a-z]:[/\\]|virtual:)[\w@]/i;

const NITRO_UNAVAILABLE = "vuesho:nitro-unavailable";

export function nitroPlugins(state: State): Plugin[] {
  const build: Build = { externals: new Map(), nitroImports: new Map() };
  const externalFiles = new Map<string, string>();
  let bundled: ((name: string) => boolean) | undefined;
  const vueBuilds = new Map<string, string | undefined>();

  return [
    // Vite leaves a dependency out of a server environment only when it resolves from the root
    // (`createIsConfiguredAsExternal`), while pnpm installs those of Vuesho next to it, so they would be bundled
    // without Nitro's plugins (https://nitro.build/docs/assets#files-referenced-by-url), and a `.wasm` would fail.
    {
      name: "vuesho:server-deps",
      apply: "build",
      enforce: "pre",
      applyToEnvironment: (environment) => environment.name === "ssr",
      resolveId: {
        filter: { id: BARE },
        async handler(id, importer, options) {
          if (!importer || isBuiltin(id)) return;

          if (!bundled) {
            const { noExternal } = this.environment.config.resolve;
            const filter =
              noExternal === true
                ? undefined
                : createFilter(undefined, noExternal, { resolve: false });

            bundled = (name) => !filter || !filter(name);
          }
          if (bundled(parsePackageName(id))) return;
          const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });
          if (
            !resolved ||
            resolved.external ||
            !/[/\\]node_modules[/\\].+\.[cm]?js(?:\?|$)/.test(resolved.id)
          ) {
            return resolved;
          }

          const known = externalFiles.get(id);
          if (known !== undefined && known !== resolved.id) return resolved;

          if (known === undefined) {
            externalFiles.set(id, resolved.id);
            build.externals.set(id, importer.split("?")[0]!);
          }

          return { id, external: true };
        },
      },
      buildEnd() {
        const own = `${normalizePath(path.dirname(OWN_MANIFEST))}/`;
        for (const id of this.getModuleIds()) {
          const info = this.getModuleInfo(id);
          if (!info || id.startsWith(own)) continue;

          let file: string | undefined;

          for (const list of [info.importedIds, info.dynamicallyImportedIds]) {
            for (const imported of list) {
              if (!NITRO_RUNTIME.test(imported)) continue;
              file ??= normalizePath(
                path.relative(this.environment.config.root, id.split("?")[0]!),
              );

              const files = build.nitroImports.get(imported) ?? new Set();
              build.nitroImports.set(imported, files.add(file));
            }
          }
        }
      },
    },
    {
      name: "vuesho:server-deps:nitro",
      apply: "build",
      enforce: "pre",
      applyToEnvironment: (environment) => environment.name === "nitro",
      resolveId: {
        filter: { id: BARE },
        // Resolved here, the import reaches Nitro's plugins for the preset, like unwasm for the `.wasm` of
        // `@pierre/highlights`, whose module it gives as a `WebAssembly.Module`, as Workers take it.
        handler(id, importer, options) {
          const from = build.externals.get(id);
          if (
            !from ||
            !importer ||
            !build.serverDir ||
            !importer.startsWith(build.serverDir + path.sep)
          ) {
            return;
          }

          return this.resolve(id, from, { ...options, skipSelf: true });
        },
      },
    },
    // Nitro bundles with the `node` condition (https://nitro.build/config/build#noexternals), which gives Vue's
    // CommonJS builds (https://github.com/vuejs/core/tree/main/packages/vue#which-dist-file-to-use): they bring the
    // template compiler, and make `vue/server-renderer` an `export *` of CommonJS.
    {
      name: "vuesho:vue-builds",
      apply: "build",
      enforce: "pre",
      applyToEnvironment: (environment) => environment.name === "nitro",
      resolveId: {
        filter: { id: VUE_PACKAGES.map((name) => exactRegex(name)) },
        async handler(id, importer, options) {
          const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });
          if (!resolved || resolved.external) return resolved;

          if (!vueBuilds.has(resolved.id)) {
            let found: string | undefined;

            for (
              let dir = path.dirname(resolved.id);
              path.dirname(dir) !== dir;
              dir = path.dirname(dir)
            ) {
              const manifest = await readFile(path.join(dir, "package.json"), "utf8").then(
                JSON.parse,
                () => undefined,
              );

              // A folder inside a package can have a `package.json` without a name, like `server-renderer` of `vue`.
              if (manifest?.name === id) {
                found = manifest.module && normalizePath(path.join(dir, manifest.module));
                break;
              }
            }

            vueBuilds.set(resolved.id, found);
          }

          const file = vueBuilds.get(resolved.id);
          return file ? { ...resolved, id: file } : resolved;
        },
      },
    },
    // Works around unjs/env-runner#108, open in env-runner 0.3.11: `createViteHotChannel()` doesn't set `skipFsCheck`,
    // so Vite checks each module of Nitro's dev worker against `server.fs.allow`. Remove it once env-runner sets the
    // flag.
    {
      name: "vuesho:linked-packages",
      apply: "serve",
      config(config) {
        const fs = config.server?.fs;
        if (fs?.strict === false) return;
        // The root as Vite resolves it, by its real path. A list that the site sets replaces Vite's default, the site's
        // workspace.
        const { root, builtOnVuesho } = state.getProject();
        const allowed = fs?.allow?.map((dir) => path.resolve(root, dir)) ?? [
          searchForWorkspaceRoot(root),
        ];

        const folders = [
          path.dirname(OWN_MANIFEST),
          path.dirname(fileURLToPath(import.meta.resolve("nitro/package.json"))),
        ];

        for (const [name, from] of builtOnVuesho) {
          const folder = findInstalledFolder(name, from);
          if (folder) folders.push(realpathSync(folder));
        }

        const isAllowed = (workspace: string) =>
          allowed.some((dir) => {
            const relative = path.relative(dir, workspace);
            return !relative.startsWith("..") && !path.isAbsolute(relative);
          });

        const outside = new Set<string>();
        for (const folder of folders) {
          const workspace = searchForWorkspaceRoot(folder);
          if (!isAllowed(workspace)) outside.add(workspace);
        }

        if (outside.size === 0) return;
        return { server: { fs: { allow: [...(fs?.allow ? [] : allowed), ...outside] } } };
      },
    },
    {
      name: "vuesho:nitro-runtime",
      enforce: "pre",
      apply: () => state.runsScript,
      // Vite resolves an import that its server environment leaves external without the plugins, as Nitro's own
      // environments in development don't leave them (`noExternal` of `createServiceEnvironment()`).
      config: () => ({ ssr: { noExternal: [NITRO_RUNTIME] } }),
      resolveId: {
        filter: { id: NITRO_RUNTIME },
        handler(id, importer) {
          const from = importer?.split("?")[0];
          const query = new URLSearchParams({ id });

          if (from) query.set("from", normalizePath(path.relative(state.getProject().root, from)));
          return `\0${NITRO_UNAVAILABLE}?${query}`;
        },
      },
      load: {
        filter: { id: prefixRegex(`\0${NITRO_UNAVAILABLE}?`) },
        handler(id) {
          const query = new URLSearchParams(id.split("?")[1]);
          const from = query.get("from");
          const message = describeNitroUnavailable(
            query.get("id")!,
            from ? [from] : [],
            "`vuesho run`",
          );

          return `throw new Error(${JSON.stringify(message)});\n`;
        },
      },
    },
    {
      name: "vuesho:build",
      enforce: "pre",
      nitro: createBuildModule(build, state.buildModules),
      async config(config) {
        const plugins = await state
          .getProject()
          .config.getBuildPlugins()
          .catch(() => undefined);
        const nitro = plugins?.nitro ?? [];

        build.varies = plugins?.varies ?? [];

        const prefix = config.base?.startsWith("/") ? config.base.replace(/\/$/, "") : "";

        build.plugins = nitro.map(({ plugin, options }) => {
          const { routeRules } = options as NitroConfig;
          if (!routeRules) return { plugin, options };

          const rules: NonNullable<NitroConfig["routeRules"]> = {};

          for (const [pattern, rule] of Object.entries(routeRules)) {
            const { redirect } = rule;
            let to: string | undefined;
            if (typeof redirect === "string") to = redirect;
            else if (redirect) to = redirect.to;

            if (!to?.startsWith("/") || to.startsWith("//")) {
              rules[pattern] = rule;
              continue;
            }

            const [pathname, rest] = splitPath(to);

            const sitePathname = pathname.endsWith("/**")
              ? pathname
              : applyTrailingSlash(pathname, state.options.trailingSlash);
            const at = prefix + sitePathname + rest;

            rules[pattern] = {
              ...rule,
              redirect: typeof redirect === "object" ? { ...redirect, to: at } : at,
            };
          }

          return { plugin, options: { ...options, routeRules: rules } };
        });

        build.viteNitro = config.nitro;

        if (state.runsScript) {
          const options = state.getProject().nitroOptions;

          addPluginRules(options, build.plugins);
          state.buildModules.set("nitro-options", toValueModule(readServerNitroOptions(options)));
          state.buildModules.set("files", "");
        }
      },
      renderChunk: {
        filter: { code: SERVER_ROOT },
        handler(code, chunk) {
          if (this.environment.name !== "nitro") return;
          const up = path.posix.relative(path.posix.dirname(chunk.fileName), "") || ".";
          const root = path.posix.join(up, build.serverFiles!.root);
          return code.replace(JSON.stringify(SERVER_ROOT), JSON.stringify(`${root}/`));
        },
      },
      async writeBundle(output, bundle) {
        if (this.environment.name === "nitro") {
          if (build.serverFiles && output.dir) await copyServerFiles(build.serverFiles, output.dir);
          return;
        }

        const entry = Object.values(bundle).find(
          (chunk): chunk is Rolldown.OutputChunk =>
            chunk.type === "chunk" && chunk.facadeModuleId === normalizePath(SERVER_ENTRY),
        );
        if (!entry || !output.dir) return;

        build.server = path.join(output.dir, entry.fileName);
        // Modules are named by their real paths, and the output is in the root, which can be a link.
        build.serverDir = await realpath(output.dir);
      },
      // The built server imports the modules of the build as they are, which the generation gives from memory, then
      // Nitro's bundle, once they are known (https://rolldown.rs/reference/Interface.PartialResolvedId).
      resolveId: {
        filter: { id: prefixRegex(BUILD_MODULES) },
        handler(id) {
          if (isServerBuild(this.environment, state.getProject())) return { id, external: true };

          return `\0${id}`;
        },
      },
      load: {
        filter: { id: prefixRegex(`\0${BUILD_MODULES}`) },
        handler: (id) => getBuildModuleCode(state.buildModules, id.slice(1)),
      },
    },
    // `vuesho run` runs the site in its own module runner, where Nitro's dev worker would import the server entry
    // again.
    ...nitroPlugin().map((plugin): Plugin => {
      const { apply } = plugin;

      return {
        ...plugin,
        apply(config, env) {
          if (state.runsScript) return false;
          if (typeof apply === "function") return apply(config, env);
          return (apply ?? env.command) === env.command;
        },
      };
    }),
  ];
}
