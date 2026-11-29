import { existsSync } from "node:fs";
import path from "node:path";

export const packageManagers = ["npm", "pnpm", "yarn", "bun"] as const;
export type PackageManager = (typeof packageManagers)[number];

const LOCKFILES: [file: string, manager: PackageManager][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["package-lock.json", "npm"],
];

/**
 * The package manager of the project in a folder, by the lockfile of the folder or of a folder above it, like the root
 * of its workspace, or else the one that runs the command.
 */
export function detectPackageManager(dir: string): PackageManager {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    const lockfile = LOCKFILES.find(([file]) => existsSync(path.join(at, file)));
    if (lockfile) return lockfile[1];
    if (path.dirname(at) === at) break;
  }

  const agent = process.env.npm_config_user_agent?.split("/")[0];
  return packageManagers.find((manager) => manager === agent) ?? "npm";
}
