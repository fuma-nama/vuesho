import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exactRegex, prefixRegex } from "@rolldown/pluginutils";
import {
  createIdResolver,
  normalizePath,
  type DevEnvironment,
  type Plugin,
  type Rolldown,
} from "vite";
import type { entries } from "../../tsdown.config";
import { getErrorMessage, VueshoError } from "../site/error";
import { isMissingPath } from "../site/file-path";
import type { State } from "./state";

interface Manifest {
  exports?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

export function readManifest(file: string): Manifest | undefined {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    throw new VueshoError(
      `${file} is no valid JSON: ${getErrorMessage(error)}. Fix it, or install the package again.`,
      { cause: error },
    );
  }
}

/** By the package's own name, so it is found from the source as from the build. */
export const OWN_MANIFEST = fileURLToPath(import.meta.resolve("vuesho/package.json"));

/** A file that the Vite plugin and the binary load by path, named as an entry of `tsdown.config.ts`. */
export const resolveBuiltFile = (name: keyof typeof entries) =>
  path.join(path.dirname(OWN_MANIFEST), "dist", `${name}.js`);

const { peerDependenciesMeta = {} } = readManifest(OWN_MANIFEST) ?? {};
const OPTIONAL_PEERS = Object.keys(peerDependenciesMeta).filter(
  (name) => peerDependenciesMeta[name]?.optional,
);

export const parsePackageName = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

/**
 * The folder of a package where Node and Vite look for it from the folder `from`, without `NODE_PATH` and the global
 * folders, which Vite doesn't read.
 */
export function findInstalledFolder(name: string, from: string): string | undefined {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const folder = path.join(dir, "node_modules", name);
    if (existsSync(path.join(folder, "package.json"))) return folder;
    if (path.dirname(dir) === dir) return;
  }
}

/** The real folders of `vuesho` and of the packages built on it that the site has, as Vite names their modules. */
export function listVueshoPackageFolders(builtOnVuesho: ReadonlyMap<string, string>): string[] {
  // Node resolves the manifest by its real path.
  const folders = [path.dirname(OWN_MANIFEST)];

  for (const [name, from] of builtOnVuesho) {
    const folder = findInstalledFolder(name, from);
    if (folder) folders.push(realpathSync(folder));
  }

  return folders;
}

/**
 * The packages built on Vuesho that the site depends on, directly or through one another, which the site's Vite
 * bundles with `vuesho`, each with the folder it is installed for.
 */
export function findPackagesBuiltOnVuesho(root: string): Map<string, string> {
  const found = new Map<string, string>();
  const seen = new Set<string>();
  const visit = (names: string[], from: string) => {
    for (const name of names) {
      if (name === "vuesho" || seen.has(name)) continue;
      seen.add(name);

      const folder = findInstalledFolder(name, from);
      if (!folder) continue;
      const pkg = readManifest(path.join(folder, "package.json"));
      if (pkg?.dependencies?.vuesho || pkg?.peerDependencies?.vuesho) {
        found.set(name, from);
        // A package manager installs the dependencies of a package next to its real folder.
        visit(Object.keys(pkg?.dependencies ?? {}), realpathSync(folder));
      }
    }
  };

  const own = readManifest(path.join(root, "package.json"));

  visit(
    Object.keys({ ...own?.dependencies, ...own?.devDependencies, ...own?.optionalDependencies }),
    root,
  );

  return found;
}

/**
 * A plugin of Vite's scan of dependencies, which reads what the site imports from Vuesho and the packages built on it:
 * the scan leaves the packages of `optimizeDeps.exclude` unread, so their dependencies were found once a page loaded
 * them, and Vite optimized again and reloaded the page. An import of one of them resolves to its file, which the scan
 * then reads, from the folder its package is installed for. `createIdResolver()` resolves as the browser's environment
 * does, without its optimizer, which waits for this scan.
 */
export function scanVueshoPackages(
  packages: ReadonlyMap<string, string>,
  environment: () => DevEnvironment | undefined,
): Rolldown.Plugin {
  let resolve: ReturnType<typeof createIdResolver> | undefined;

  return {
    name: "vuesho:scan-packages",
    resolveId: {
      order: "pre",
      filter: {
        id: [...packages.keys()].flatMap((name) => [exactRegex(name), prefixRegex(`${name}/`)]),
      },
      async handler(id) {
        const client = environment();
        const from = packages.get(parsePackageName(id));
        if (!client || from === undefined) return;

        resolve ??= createIdResolver(client.getTopLevelConfig());
        const file = await resolve(client, id, path.join(from, "package.json"));

        // A file the scan doesn't read, like a stylesheet, stays external.
        return file && /\.(?:[cm]?[jt]sx?|vue)$/.test(file) ? file : undefined;
      },
    },
  };
}

/**
 * Fails once on an optional peer that the build imports and the site doesn't have, where Vite would give a module that
 * throws, and the build would report each name imported from it.
 */
export function optionalPeersPlugin({ getProject: use }: State): Plugin {
  const reported = new Set<string>();

  return {
    name: "vuesho:optional-peers",
    enforce: "pre",
    resolveId: {
      filter: { id: OPTIONAL_PEERS.flatMap((peer) => [exactRegex(peer), prefixRegex(`${peer}/`)]) },
      async handler(id, importer, options) {
        const peer = parsePackageName(id);
        if (!importer) return;

        const { root } = use();
        const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });

        // A file on disk, or the package where Node finds it, never what Vite gives for a missing package.
        const file = importer.split("?")[0]!;
        const onDisk = resolved && existsSync(resolved.id.split("?")[0]!);
        const found =
          onDisk ||
          findInstalledFolder(peer, path.isAbsolute(file) ? path.dirname(file) : root) !==
            undefined;
        if (found || reported.has(peer)) return resolved;

        reported.add(peer);

        const from = normalizePath(path.relative(root, file));

        this.error(
          new VueshoError(
            `${from} imports "${id}", an optional peer dependency of vuesho that the site doesn't have: install ${peer} in the site.`,
          ),
        );
      },
    },
  };
}
