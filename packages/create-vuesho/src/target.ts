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

export const SITE_DIR = "docs";

export type Target = { root: string; name: string } & (
  | { kind: "new"; project?: undefined }
  | { kind: "package"; project: string; listed: boolean }
  | { kind: "existing"; project: string; manifest: PackageJson }
);

export function resolveTarget(dir: string): Target {
  const root = path.resolve(dir);
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return { kind: "new", root, name: path.basename(root) };

  const manifest: PackageJson = JSON.parse(readFileSync(file, "utf8"));
  const site = path.join(root, SITE_DIR);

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

export const hasFiles = (target: Target): boolean =>
  target.kind !== "existing" && existsSync(target.root) && readdirSync(target.root).length > 0;

export const getRunCommand = (manager: PackageManager, script: string) =>
  manager === "npm" || manager === "bun" ? `${manager} run ${script}` : `${manager} ${script}`;
