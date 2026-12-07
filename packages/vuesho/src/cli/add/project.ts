import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isInside, toPosix } from "./imports";
import { readSources, type PackageSources } from "./sources";

export const VUESHO_PACKAGE = "vuesho";
const THEME_MODULE = "theme";
const WHOLE_UI_MODULE = "ui";

export interface Project {
  root: string;
  packageName: string;
  packageDir: string;
  uiDir: string;
  filesUrl?: string;
}

const projectSources = new WeakMap<Project, Map<string, PackageSources>>();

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

export const isSlot = (module: string) => /\/slots\/[^/]+$/.test(module);

export function listModuleFiles(project: Project, source: string): string[] {
  const files: string[] = [];
  for (const file of getPackageSources(project).files.keys()) {
    if (isInside(file, source)) files.push(file);
  }
  return files.sort();
}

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

export const getUiSourceDir = (project: Project) => path.join(project.packageDir, "src/ui");

function resolveThemeDir(project: Project): string | undefined {
  const entry = resolveSource(project, "vuesho/theme/default");
  return entry && path.dirname(entry);
}

const projectModules = new WeakMap<Project, Map<string, string>>();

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

export const getCopyDir = (project: Project, packageName: string, module: string) =>
  path.join(project.uiDir, packageName === VUESHO_PACKAGE ? "" : packageName, module);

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

function resolvePackageDir(dir: string, name: string): string {
  return path.dirname(
    createRequire(path.join(dir, "package.json")).resolve(`${name}/package.json`),
  );
}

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

export function findSpecifier(project: Project, file: string): string | undefined {
  const subpath = getPackageSources(project).subpaths.get(file);
  return subpath && project.packageName + subpath.slice(1);
}
