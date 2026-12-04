import { existsSync, globSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vue from "@vitejs/plugin-vue";
import type { DepsConfig, ExportsOptions, UserConfig } from "tsdown";
import type { SourceList } from "../packages/vuesho/src/cli/add/sources.ts";
import compileVue from "unplugin-vue/rolldown";
import { configDefaults, defineConfig, type ViteUserConfig } from "vitest/config";

const root = fileURLToPath(new URL("..", import.meta.url));

/** For the parts of Fumadocs that a package bundles, since a site installs no React. */
export const REACT_SHIM = fileURLToPath(new URL("shims/react.ts", import.meta.url));

interface PackageExports {
  entries: Record<string, string>;
  /** The paths of `exports` by their files in `src`: a script builds into `dist`, another file ships as it is. */
  sources?: Record<string, string>;
}

type BuildOptions = PackageExports &
  Omit<UserConfig, "exports" | "deps"> & {
    exports?: ExportsOptions;
    deps?: Omit<DepsConfig, "neverBundle"> & { neverBundle?: (string | RegExp)[] };
  };

const SCRIPT = /\.(ts|vue)$/;
const isBuilt = (file: string) => file.startsWith("./src/") && SCRIPT.test(file);

/** `exports` lists each module, since one pattern can't reach both a folder's `index.js` and a script's `.js`. */
export function uiModules(dir: string, names: string[]): Record<string, string> {
  const modules: Record<string, string> = {};
  for (const name of names) {
    const file = [`src/ui/${name}/index.ts`, `src/ui/${name}.ts`].find((each) =>
      existsSync(path.join(dir, each)),
    );
    if (!file) {
      throw new Error(
        `"${name}" is no module of \`src/ui\` in ${dir}: a folder with an \`index.ts\`, or a script.`,
      );
    }
    modules[name ? `./ui/${name}` : "./ui"] = `./${file.replace("src/ui//", "src/ui/")}`;
  }
  return modules;
}

export function sourceEntries(sources: Record<string, string>): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const file of Object.values(sources)) {
    if (isBuilt(file)) entries[file.slice("./src/".length).replace(/\.ts$/, "")] = file.slice(2);
  }
  return entries;
}

export function sourceExports(sources: Record<string, string>): Record<string, string> {
  const exports: Record<string, string> = {};
  for (const [key, file] of Object.entries(sources)) {
    exports[key] = isBuilt(file)
      ? `${file.replace("./src/", "./dist/").replace(/\.ts$/, "")}.js`
      : file;
  }
  return exports;
}

/**
 * tsdown runs the builds of a config together, so the declarations of the entries don't exist while this build writes
 * its own. An export whose type comes from an entry declares its type, as `isolatedDeclarations` would require.
 */
export function sourcesBuild(sources: Record<string, string>): UserConfig {
  return {
    entry: sourceEntries(sources),
    platform: "neutral",
    unbundle: true,
    root: "src",
    clean: false,
    // tsdown would export the first stylesheet the build emits.
    exports: false,
    plugins: [
      // Otherwise `unplugin-vue` writes the paths of the build machine into each component.
      compileVue({ isProduction: true }),
      {
        // `vuesho add` copies the sources of an installed package from this list: `dist` folds a module that only
        // re-exports, and drops the imports of types.
        name: "ui-sources",
        async generateBundle() {
          if (!existsSync("src/ui")) return;

          const { IMPORTING_FILE, readImports, toPosix } =
            await import("../packages/vuesho/src/cli/add/imports.ts");
          const src = path.resolve("src");
          const listed = new Set<string>();
          for (const entry of globSync("{ui,theme}/**/*", { cwd: src, withFileTypes: true })) {
            if (entry.isFile()) listed.add(path.join(entry.parentPath, entry.name));
          }
          const list: SourceList = { files: {}, exports: {} };
          for (const [subpath, file] of Object.entries(sources)) {
            if (!isBuilt(file)) continue;
            listed.add(path.resolve(file));
            list.exports[subpath] = file.slice("./src/".length);
          }

          for (const file of [...listed].sort()) {
            const imports: Record<string, string> = {};
            list.files[toPosix(path.relative(src, file))] = imports;
            if (!IMPORTING_FILE.test(file)) continue;

            for (const { specifier } of readImports(file, readFileSync(file, "utf8"))) {
              if (!specifier.startsWith(".")) continue;

              // A stylesheet, whose import the "stylesheets" plugin keeps.
              const named = path.resolve(path.dirname(file), specifier);
              const resolved = statSync(named, { throwIfNoEntry: false })?.isFile()
                ? named
                : (await this.resolve(specifier, file))?.id;
              if (!resolved || !path.isAbsolute(resolved)) {
                throw new Error(`${file} imports "${specifier}", which the build can't resolve.`);
              }
              imports[specifier] = toPosix(path.relative(src, resolved));
            }
          }

          this.emitFile({
            type: "asset",
            fileName: "ui-sources.json",
            source: `${JSON.stringify(list, null, 2)}\n`,
          });
        },
      },
      {
        name: "stylesheets",
        resolveId: {
          filter: { id: /^\..*\.css$/ },
          handler(id, importer) {
            if (!importer) return;
            const file = path.resolve(path.dirname(importer.split("?")[0]!), id);
            const fileName = path.relative(path.resolve("src"), file);
            this.emitFile({ type: "asset", fileName, source: readFileSync(file) });
            return { id, external: true };
          },
        },
      },
    ],
    dts: { tsc: { vue: true } },
  };
}

export const BUILD_DEFAULTS = {
  target: "es2023",
  platform: "neutral",
  fixedExtension: false,
  checks: { bundlerTimings: false },
} satisfies UserConfig;

export function packageBuild({
  entries,
  sources = {},
  exports,
  deps,
  ...options
}: BuildOptions): UserConfig[] {
  const { name } = readJson("package.json");
  const { plugins = [], ...rest } = options;
  const shared: UserConfig = {
    ...BUILD_DEFAULTS,
    deps: {
      onlyBundle: false,
      ...deps,
      neverBundle: [
        // A module that imports an entry of the package by its name, like the UI does, imports the built entry.
        new RegExp(`^${escape(name)}(/|$)`),
        // The neutral platform resolves no builtin of Node, which the modules that run in Node import.
        /^node:/,
        // `@types/hast` is an optional peer of a package whose declarations name it.
        "hast",
        ...(deps?.neverBundle ?? []),
      ],
    },
  };
  return [
    {
      ...shared,
      entry: entries,
      dts: { tsc: { vue: true } },
      plugins: [compileVue({ isProduction: true }), plugins],
      exports: { customExports: sourceExports(sources), ...exports },
      onSuccess: async ({ cwd }) => (await import("./notices.ts")).writeNotices(cwd),
      ...rest,
    },
    ...(Object.values(sources).some(isBuilt) ? [{ ...shared, ...sourcesBuild(sources) }] : []),
  ];
}

const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

function workspaceOf(dir: string) {
  const folders = new Map<string, string>();
  for (const name of readdirSync(path.join(root, "packages"))) {
    const folder = path.join(root, "packages", name);
    if (existsSync(path.join(folder, "package.json"))) {
      folders.set(readJson(path.join(folder, "package.json")).name, folder);
    }
  }
  const reached = new Map<string, string>();
  const visit = (name: string) => {
    const folder = folders.get(name);
    if (!folder || reached.has(name)) return;
    reached.set(name, folder);
    const manifest = readJson(path.join(folder, "package.json"));
    const deps = {
      ...manifest.dependencies,
      ...manifest.devDependencies,
      ...manifest.peerDependencies,
    };
    for (const dep of Object.keys(deps)) visit(dep);
  };
  visit(readJson(path.join(dir, "package.json")).name);
  visit("vuesho");
  return reached;
}

type Alias = { find: string | RegExp; replacement: string };

async function aliasesOf(name: string, folder: string): Promise<Alias[]> {
  const config = path.join(folder, "tsdown.config.ts");
  if (!existsSync(config)) return [];
  const { entries = {}, sources = {} }: Partial<PackageExports> = await import(
    pathToFileURL(config).href
  );
  const aliases: Alias[] = [];
  for (const [key, file] of Object.entries(sources)) {
    if (!file.startsWith("./src/")) continue;
    aliases.push({
      find: new RegExp(`^${escape(name + key.slice(1)).replace("\\*", "(.*)")}$`),
      replacement: path.join(folder, file.replace("*", "$1")),
    });
  }
  for (const [entry, file] of Object.entries(entries)) {
    const subpath = entry.replace(/(^|\/)index$/, "");
    aliases.push({
      find: new RegExp(`^${escape(subpath ? `${name}/${subpath}` : name)}$`),
      replacement: path.join(folder, file),
    });
  }
  return aliases;
}

// A test that starts a Vite server or builds a site takes 25 s on a CI runner at most.
const timeouts = { testTimeout: 60_000, hookTimeout: 60_000 };

export function packageTests(
  dir: string,
  {
    alias = [],
    ...config
  }: ViteUserConfig & {
    /** Aliases that come before those of the packages, like a components module of the tests. */
    alias?: Alias[];
  } = {},
) {
  return defineConfig(async () => {
    const name = readJson(path.join(dir, "package.json")).name;
    const packages: Promise<Alias[]>[] = [];
    for (const [name, folder] of workspaceOf(dir)) packages.push(aliasesOf(name, folder));
    const aliases = [...alias];
    for (const own of await Promise.all(packages)) aliases.push(...own);
    aliases.push({
      find: "virtual:vuesho/code-themes",
      replacement: path.join(root, "packages/testing/src/code-themes.ts"),
    });

    return {
      root: dir,
      plugins: [vue()],
      ...config,
      resolve: { alias: aliases },
      // Tests write their sites under the temporary folder.
      server: { fs: { allow: [root, realpathSync(tmpdir())] } },
      // A project extends the config with its arrays appended, so the config has no `include` of its own then.
      test: existsSync(path.join(dir, "test/hydration/server-entry.ts"))
        ? {
            ...timeouts,
            ...config.test,
            projects: [
              {
                extends: true,
                test: {
                  name,
                  include: ["test/**/*.test.ts"],
                  exclude: [...configDefaults.exclude, "test/hydration.test.ts"],
                },
              },
              {
                extends: true,
                test: {
                  name: `${name}:hydration`,
                  include: ["test/hydration.test.ts"],
                  globalSetup: [path.join(root, "packages/testing/src/render.ts")],
                },
              },
            ],
          }
        : { name, include: ["test/**/*.test.ts"], ...timeouts, ...config.test },
    };
  });
}
