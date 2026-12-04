// The build and the tests of a package of the workspace, which its `tsdown.config.ts` and `vitest.config.ts` call.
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

/**
 * The shim of React, which a package aliases `react` to when the parts of Fumadocs it bundles import React where they
 * run, since a site installs no React. A package whose bundled parts reach React only in code the bundler drops leaves
 * `react` to the devDependency, since the shim would need every name they import.
 */
export const REACT_SHIM = fileURLToPath(new URL("shims/react.ts", import.meta.url));

interface PackageExports {
  /** The entries of the build, by their names in `dist`. */
  entries: Record<string, string>;
  /**
   * The paths of `exports` by their files in `src`, like the UI. A script builds into `dist` at its path in `src`, and
   * another file, like a stylesheet, ships as it is.
   */
  sources?: Record<string, string>;
}

type BuildOptions = PackageExports &
  Omit<UserConfig, "exports" | "deps"> & {
    exports?: ExportsOptions;
    deps?: Omit<DepsConfig, "neverBundle"> & { neverBundle?: (string | RegExp)[] };
  };

const SCRIPT = /\.(ts|vue)$/;
const isBuilt = (file: string) => file.startsWith("./src/") && SCRIPT.test(file);

/**
 * The public modules of the UI of the package in `dir`, as `sources`: `./ui/<name>` for each name, a folder of `src/ui`
 * with an `index.ts` or a script, and `./ui` for `""`, the whole UI. A module is public when it ports a public module of
 * Fumadocs or Fumapress that a site has a use for, when the docs have a site or a plugin import it, or when it holds
 * state a page must have once. That another package of the workspace imports it is no reason. The others are private:
 * the UI imports them by path, and `vuesho add` copies them with a copy that imports them. `exports` lists each module,
 * since one pattern can't reach both a folder's `index.js` and a script's `.js`.
 */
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

/**
 * The scripts of `sources` as entries named after their paths in `src`, as Rolldown names the other modules of
 * `sourcesBuild()`: `ui/banner/index` for `src/ui/banner/index.ts`, and `theme/Root.vue` for `src/theme/Root.vue`.
 */
export function sourceEntries(sources: Record<string, string>): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const file of Object.values(sources)) {
    if (isBuilt(file)) entries[file.slice("./src/".length).replace(/\.ts$/, "")] = file.slice(2);
  }
  return entries;
}

/** The `exports` of `sources`, each script at the file it builds to. */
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
 * The build of the scripts of `sources`, like the UI, beside the build of the entries: each module builds into `dist` at
 * its path in `src`, as Fumadocs builds its UI, so a site bundles only the modules it reaches, and it lists the sources
 * that `vuesho add` copies. The `.vue` files compile as tsdown documents for Vue
 * (https://tsdown.dev/recipes/vue-support), so a site compiles none: Vue's compiler needs TypeScript for a props type
 * imported from another file. A module imports an entry of the other build by the package's name, so a page has one
 * copy of it. A stylesheet that a module imports, like the styles of a component, is copied beside it.
 *
 * tsdown runs the builds of a config together, after it cleans `dist`, so the declarations of the other build don't
 * exist while this build writes its own, and its TypeScript can't resolve the package's name. A type it infers through
 * such an import is written as a name without the import that declares it, like that of `export default { ... }
 * satisfies Theme`, so an export whose type depends on the other build declares its type, as `isolatedDeclarations`
 * would require (https://www.typescriptlang.org/tsconfig/#isolatedDeclarations). The declarations test of `vuesho`
 * checks that their names resolve.
 */
export function sourcesBuild(sources: Record<string, string>): UserConfig {
  return {
    entry: sourceEntries(sources),
    // The UI runs in the browser and on the server of any runtime.
    platform: "neutral",
    unbundle: true,
    root: "src",
    clean: false,
    // Its `exports` are the paths of `sources`, which the other build writes. tsdown would also export the first
    // stylesheet the build emits.
    exports: false,
    plugins: [
      // For production, as tsdown's recipe compiles it. Otherwise `unplugin-vue` also turns on its mode of the dev
      // tools, which renders without an inlined template and writes the paths of the build machine into each component.
      // So the props of the UI lose their runtime types, and `vuesho dev` doesn't warn of a value of the wrong type or a
      // missing required prop, which the declarations still check in a `.vue` or `.ts` file. Those warnings never
      // caught a misspelled prop, which falls through as an attribute, or a wrong value of a union of strings.
      compileVue({ isProduction: true }),
      {
        // The list of the sources that `vuesho add` copies (`SourceList` of `cli/add/sources.ts` of `vuesho`): the files
        // of `src/ui` and `src/theme`, and the scripts of `sources`, each with the file that each of its relative imports
        // resolves to, and the script of each path of `exports`. `vuesho add` downloads the sources of a package installed
        // from npm, so the list is all it knows of them: `dist` folds a module that only re-exports into those that import
        // it, and a component's imports of types are only in its source.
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

              // A specifier that names a file is that file, like a stylesheet, which the "stylesheets" plugin keeps an
              // import of.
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

/**
 * What every build of the packages shares: code for any runtime, as files named `.js`, and no timings of the bundler,
 * since the declarations are most of each build.
 */
export const BUILD_DEFAULTS = {
  target: "es2023",
  platform: "neutral",
  fixedExtension: false,
  checks: { bundlerTimings: false },
} satisfies UserConfig;

/**
 * Builds the entries, and the scripts of `sources` with `sourcesBuild()`, then writes `exports` and the third-party
 * notices.
 */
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
        // The types of `hast`, which `@types/hast` gives, are the site's own, an optional peer of a package whose
        // declarations name them, as for `vuesho`.
        "hast",
        ...(deps?.neverBundle ?? []),
      ],
    },
  };
  const sourcesConfig: UserConfig = { ...shared, ...sourcesBuild(sources) };
  const writeNotices = async ({ cwd }: { cwd: string }) =>
    (await import("./notices.ts")).writeNotices(cwd);

  // A package of UI alone, like a layout, writes its `exports` from `sources` in the build of `sources`, which exports
  // none of the modules it builds.
  if (Object.keys(entries).length === 0) {
    return [
      {
        ...sourcesConfig,
        clean: true,
        plugins: [sourcesConfig.plugins, plugins],
        exports: { exclude: ["**/*"], customExports: sourceExports(sources), ...exports },
        onSuccess: writeNotices,
        ...rest,
      },
    ];
  }

  return [
    {
      ...shared,
      entry: entries,
      // The entries import the components of the package by path, like a badge of the page tree that the server renders,
      // so they compile them as the build of `sources` does.
      dts: { tsc: { vue: true } },
      plugins: [compileVue({ isProduction: true }), plugins],
      // tsdown writes `exports` from the entries of this build, and the build of `sources` adds none.
      exports: { customExports: sourceExports(sources), ...exports },
      onSuccess: writeNotices,
      ...rest,
    },
    ...(Object.values(sources).some(isBuilt) ? [sourcesConfig] : []),
  ];
}

const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** The folders of `vuesho`, of the package in `dir`, and of the packages of the workspace they depend on, by name. */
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

/** Resolves the entries and the sources of a package to its files. */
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

// A test, or a hook like `beforeAll`, that starts a Vite server or builds a site takes 25 s on a CI runner at most, and a
// slower runner takes a third longer.
const timeouts = { testTimeout: 60_000, hookTimeout: 60_000 };

/**
 * The tests of the package in `dir`, one project of the root's Vitest. It and the packages of the workspace it reaches
 * resolve to their sources, so tests need no build. A package with `test/hydration/server-entry.ts` gets a second
 * project for `test/hydration.test.ts`, whose global setup renders the pages of the entry on the server first
 * (`render.ts` of `@vuesho/testing`).
 */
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
      // Tests write their sites under the temporary folder, and Vite serves files only from the allowed folders, by
      // their real paths.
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
