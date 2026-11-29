import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type { PackageManager } from "./package-manager";

export interface PackageJson {
  name?: string;
  workspaces?: string[] | { packages?: string[] };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

/** The folder of the site in a project, the new package in a workspace, and the folder of `vuesho <command>`. */
export const SITE_DIR = "docs";

/**
 * Where the site goes, in `root`, with `name`, the name of the project or of its folder:
 * - `new`: a project of its own, in a folder without `package.json`;
 * - `package`: a package of its own in the folder `docs` of the root of a workspace, `project`, whose `package.json`
 *   stays as it is;
 * - `existing`: the folder `docs` of a project, whose `package.json` gets the dependencies and the scripts.
 */
export type Target = { root: string; name: string } & (
  | { kind: "new"; project?: undefined }
  | { kind: "package"; project: string; listed: boolean }
  | { kind: "existing"; project: string; manifest: PackageJson }
);

/** Where the site goes, from the folder the command is given. */
export function resolveTarget(dir: string): Target {
  const root = path.resolve(dir);
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return { kind: "new", root, name: path.basename(root) };

  const manifest: PackageJson = JSON.parse(readFileSync(file, "utf8"));
  const site = path.join(root, SITE_DIR);

  // The patterns of the packages of a workspace, from `package.json` or from `pnpm-workspace.yaml`.
  const { workspaces } = manifest;
  const pnpmWorkspace = path.join(root, "pnpm-workspace.yaml");
  let patterns: string[] | undefined;
  if (workspaces) {
    patterns = Array.isArray(workspaces) ? workspaces : (workspaces.packages ?? []);
  } else if (existsSync(pnpmWorkspace)) {
    const config: { packages?: unknown } | null = parse(readFileSync(pnpmWorkspace, "utf8"));
    const { packages } = config ?? {};
    patterns = Array.isArray(packages) ? packages.filter((item) => typeof item === "string") : [];
  }

  if (patterns) {
    // A pattern can name the folder as a path, like `./docs/`.
    const listed = patterns.some(
      (pattern) =>
        !pattern.startsWith("!") &&
        path.matchesGlob(SITE_DIR, pattern.replace(/^\.\//, "").replace(/\/$/, "")),
    );
    return { kind: "package", root: site, name: path.basename(root), project: root, listed };
  }

  const name = manifest.name ?? path.basename(root);
  return { kind: "existing", root: site, name, project: root, manifest };
}

/** Whether the site goes to a folder of its own that has files, so writing it there needs `force`. */
export const hasFiles = (target: Target): boolean =>
  target.kind !== "existing" && existsSync(target.root) && readdirSync(target.root).length > 0;

/** The command that runs a script of `package.json`. */
export const getRunCommand = (manager: PackageManager, script: string) =>
  manager === "npm" || manager === "bun" ? `${manager} run ${script}` : `${manager} ${script}`;
