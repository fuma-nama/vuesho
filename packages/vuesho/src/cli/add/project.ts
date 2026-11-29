// The project a copy goes into, and the package it copies from: its modules, and the specifiers of its files.
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isInside, toPosix } from "./imports";
import { readSources, type PackageSources } from "./sources";

export const VUESHO_PACKAGE = "vuesho";
/** `vuesho` offers its default theme as a module beside those of its UI. */
const THEME_MODULE = "theme";
/** The whole UI of a package whose UI is one module, `src/ui/index.ts`. */
const WHOLE_UI_MODULE = "ui";

export interface Project {
  root: string;
  /** The package to copy from: `vuesho`, or a package built on it, like `@vuesho/openapi`. */
  packageName: string;
  packageDir: string;
  /**
   * Where modules are copied. A module of a package other than `vuesho` goes into the folder of the package's name, like
   * `@vuesho/openapi/operation`, so two packages' modules of the same name don't collide.
   */
  uiDir: string;
  /** Where the files of a GitHub repository are served, `raw.githubusercontent.com` by default. */
  filesUrl?: string;
}

/** The sources of the packages that a project reads, by folder, which a project lists once. */
const projectSources = new WeakMap<Project, Map<string, PackageSources>>();

/** The sources of the package in `dir` for a project, by default the package it copies from. */
export function getPackageSources(project: Project, dir = project.packageDir): PackageSources {
  let byDir = projectSources.get(project);
  if (!byDir) projectSources.set(project, (byDir = new Map()));
  let sources = byDir.get(dir);
  if (!sources) byDir.set(dir, (sources = readSources(dir, project.filesUrl)));
  return sources;
}

export function resolveProject(
  root: string,
  options: { uiDir?: string; from?: string } = {},
): Project {
  const { from = VUESHO_PACKAGE } = options;
  let manifest: string;
  try {
    manifest = createRequire(path.join(root, "package.json")).resolve(`${from}/package.json`);
  } catch {
    throw new Error(`${from} is not installed in ${root}.`);
  }

  return {
    root,
    packageName: from,
    packageDir: path.dirname(manifest),
    uiDir: path.resolve(root, options.uiDir ?? "src/ui"),
  };
}

/** A slot of a layout, like `layouts/docs/slots/sidebar`, which a site can replace while the layout stays. */
export const isSlot = (module: string) => /\/slots\/[^/]+$/.test(module);

/** The source files of a module of the package, a folder or a script. */
export function listModuleFiles(project: Project, source: string): string[] {
  const files: string[] = [];
  for (const file of getPackageSources(project).files.keys()) {
    if (isInside(file, source)) files.push(file);
  }
  return files.sort();
}

/**
 * The files of a folder of the project, or a file, without `node_modules` and links. Node's `globSync()` also leaves
 * out hidden files.
 */
export function listFiles(dir: string): string[] {
  if (statSync(dir).isFile()) return [dir];

  const files: string[] = [];
  const entries = globSync("**/*", {
    cwd: dir,
    withFileTypes: true,
    exclude: (entry) => entry.name === "node_modules" || entry.isSymbolicLink(),
  });
  for (const entry of entries) {
    if (entry.isFile()) files.push(path.join(entry.parentPath, entry.name));
  }
  return files.sort();
}

/** The folder of the sources of the UI of the package, which `getPackageSources()` gives. */
export const getUiSourceDir = (project: Project) => path.join(project.packageDir, "src/ui");

/** The folder of `vuesho/theme/default`, the source of the module `theme`, or none where the package can't import `vuesho`. */
function resolveThemeDir(project: Project): string | undefined {
  const entry = resolveSource(project, "vuesho/theme/default");
  return entry && path.dirname(entry);
}

/** The modules of the UI of a package, by the paths of their sources, a folder or a script, with their names. */
const projectModules = new WeakMap<Project, Map<string, string>>();

/**
 * The modules of the UI of a package, by the paths of their sources, with their names, their paths in `src/ui`: each
 * folder with an `index.ts`, and each script outside a folder of components, which holds `.vue` files and whose other
 * scripts are its own. A hidden folder is internal, and so is a declaration file. The build makes some of them public
 * and keeps the others private.
 */
function getUiModules(project: Project): Map<string, string> {
  let modules = projectModules.get(project);
  if (modules) return modules;

  const ui = getUiSourceDir(project);
  const componentFolders = new Set<string>();
  const scripts: string[] = [];
  modules = new Map();
  for (const file of getPackageSources(project).files.keys()) {
    if (!isInside(file, ui)) continue;
    const name = toPosix(path.relative(ui, file));
    if (name.startsWith(".") || name.includes("/.")) continue;

    if (name.endsWith(".vue")) componentFolders.add(path.dirname(file));
    else if (path.basename(file) === "index.ts") {
      if (name !== "index.ts") modules.set(path.dirname(file), path.posix.dirname(name));
    } else if (name.endsWith(".ts") && !name.endsWith(".d.ts")) scripts.push(file);
  }
  for (const script of scripts) {
    const folder = path.dirname(script);
    if (folder === ui || !componentFolders.has(folder)) {
      modules.set(script, toPosix(path.relative(ui, script)).slice(0, -".ts".length));
    }
  }

  projectModules.set(project, modules);
  return modules;
}

/**
 * The module of the UI that holds a file: the script itself, or else the deepest folder above it with an `index.ts`.
 * It is `undefined` for a file in no module, like one of a hidden folder.
 */
export function findModule(
  project: Project,
  file: string,
): { name: string; source: string } | undefined {
  const ui = getUiSourceDir(project);
  const modules = getUiModules(project);
  for (let source = file; source !== ui && isInside(source, ui); source = path.dirname(source)) {
    const name = modules.get(source);
    if (name !== undefined) return { name, source };
  }
}

/**
 * The modules of the package that a site copies, by name, with their sources: the modules of its UI, by their paths in
 * `src/ui`, except those inside the folder of another, which come with it, like the page of a layout. A slot of a
 * layout is a module of its own, which a site copies to replace that part. A package whose UI is one module,
 * `src/ui/index.ts`, also offers it whole, named `ui`, and `vuesho` offers its theme.
 */
export function listModules(project: Project): Map<string, string> {
  const ui = getUiSourceDir(project);
  const modules: [name: string, source: string][] = [];
  for (const [source, name] of getUiModules(project)) {
    const holder = findModule(project, path.dirname(source));
    if (!holder || isSlot(name)) modules.push([name, source]);
  }
  modules.sort(([a], [b]) => (a < b ? -1 : 1));

  if (getPackageSources(project).files.has(path.join(ui, "index.ts"))) {
    modules.unshift([WHOLE_UI_MODULE, ui]);
  }
  if (project.packageName === VUESHO_PACKAGE) {
    modules.unshift([THEME_MODULE, resolveThemeDir(project)!]);
  }

  return new Map(modules);
}

/** Where the project has its copy of a module of a package, by the module's path in the UI of the package. */
export const getCopyDir = (project: Project, packageName: string, module: string) =>
  path.join(project.uiDir, packageName === VUESHO_PACKAGE ? "" : packageName, module);

/**
 * The project's copy of the file of the theme that a specifier of `vuesho` resolves to, like `vuesho/layouts/notebook`,
 * named as TypeScript imports it: a script without its extension, and a folder without its `index.ts`. It is
 * `undefined` for a specifier that names no file of the theme, and when the project has no copy of the file.
 */
export function findThemeCopy(project: Project, specifier: string): string | undefined {
  if (!specifier.startsWith(`${VUESHO_PACKAGE}/`)) return;

  const theme = resolveThemeDir(project);
  const source = resolveSource(project, specifier);
  if (!theme || !source || !isInside(source, theme)) return;

  const copy = path.join(
    getCopyDir(project, VUESHO_PACKAGE, THEME_MODULE),
    path.relative(theme, source),
  );
  return existsSync(copy) ? copy.replace(/([\\/]index)?\.ts$/, "") : undefined;
}

interface Manifest {
  exports?: Record<string, unknown>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export function readManifest(dir: string): Manifest {
  const file = path.join(dir, "package.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** The folder of a package that the package in `dir` depends on, like `vuesho` for a package built on it. */
function resolvePackageDir(dir: string, name: string): string {
  return path.dirname(
    createRequire(path.join(dir, "package.json")).resolve(`${name}/package.json`),
  );
}

/**
 * The source of the script that a specifier of the package, or of `vuesho`, names by their `exports`, like
 * `vuesho/layouts/notebook`, or `undefined` for one that names no script of the list of their sources.
 */
export function resolveSource(project: Project, specifier: string): string | undefined {
  for (const name of new Set([project.packageName, VUESHO_PACKAGE])) {
    if (specifier !== name && !specifier.startsWith(`${name}/`)) continue;

    const dir =
      name === project.packageName
        ? project.packageDir
        : resolvePackageDir(project.packageDir, name);
    return getPackageSources(project, dir).exports.get(`.${specifier.slice(name.length)}`);
  }
}

/** The specifier that a copy imports a source file of the package by, from its `exports`. */
export function findSpecifier(project: Project, file: string): string | undefined {
  const subpath = getPackageSources(project).subpaths.get(file);
  return subpath && project.packageName + subpath.slice(1);
}
