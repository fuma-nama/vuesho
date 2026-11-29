// A project of a site, run by a real Vite with the plugins of `vuesho()`, so a test sees what their hooks do in Vite's
// own order, filters and environments.
import { once } from "node:events";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createBuilder, createServer, type PluginOption, type ViteDevServer } from "vite";
import { onTestFinished } from "vitest";
import vuesho from "../../vuesho/src/vite";
import { writeFiles } from "./files";
import { evaluateConfig } from "../../vuesho/src/vite/config";
import { createBuildModule, type Build } from "../../vuesho/src/vite/nitro";
import type { VueshoOptions } from "../../vuesho/src/vite/state";

// The folder of `vuesho`, which a project links.
const pkg = path.resolve(import.meta.dirname, "../../vuesho");

/** Registers what a helper undoes, like removing a project. */
export type Cleanup = (undo: () => Promise<unknown>) => void;

const cleanupAfterTest: Cleanup = (undo) =>
  onTestFinished(async () => {
    await undo();
  });

/**
 * The cleanup of the projects and servers that a group of tests shares, made in `beforeAll`, which returns `undo` to
 * run after the group. It undoes the last first, as Vitest runs the hooks after a test.
 */
export function groupCleanup() {
  const undos: (() => Promise<unknown>)[] = [];

  return {
    cleanup: ((undo) => void undos.unshift(undo)) satisfies Cleanup,
    async undo() {
      for (const undo of undos) await undo();
    },
  };
}

/** The folders of the packages of the workspace by their names, read once for the projects of the tests. */
let workspacePackages: Map<string, string> | undefined;

function findWorkspacePackage(name: string): string | undefined {
  if (!workspacePackages) {
    workspacePackages = new Map();
    const packages = path.dirname(pkg);

    for (const each of readdirSync(packages)) {
      const manifest = path.join(packages, each, "package.json");
      if (!existsSync(manifest)) continue;
      workspacePackages.set(
        JSON.parse(readFileSync(manifest, "utf8")).name,
        path.join(packages, each),
      );
    }
  }

  return workspacePackages.get(name);
}

/**
 * Writes a project under the temporary folder that links `vuesho`, and removes it after the test, or
 * with `cleanup`. It returns the real path of the project, by which Vite names its modules. `links` are as for
 * `createProject`.
 */
export async function writeProject(
  files: Record<string, string>,
  cleanup: Cleanup = cleanupAfterTest,
  links?: string[],
): Promise<string> {
  const root = await createProject(files, links);
  cleanup(() => rm(root, { recursive: true, force: true }));
  return root;
}

/**
 * Writes a project as `writeProject` does, for the caller to remove, like a project that the tests of a file share.
 * `links` are the other packages the project has installed: dependencies of `vuesho`, or packages of the workspace.
 */
export async function createProject(
  files: Record<string, string>,
  links: string[] = [],
): Promise<string> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "vuesho-project-")));
  writeFiles(root, files);

  // The server of the site imports them from the project, as a site has them installed: `vuesho`, a dependency of it,
  // or a package of the workspace.
  for (const name of ["vuesho", "vue", "vite", ...links]) {
    let target = name === "vuesho" ? pkg : path.join(pkg, "node_modules", name);
    if (!existsSync(target)) {
      const folder = findWorkspacePackage(name);
      if (!folder) {
        throw new Error(`No package "${name}" in the workspace or the dependencies of vuesho.`);
      }
      target = folder;
    }
    await mkdir(path.dirname(path.join(root, "node_modules", name)), { recursive: true });
    await symlink(target, path.join(root, "node_modules", name));
  }

  return root;
}

/** What the build reads of the plugins of the config of a project, like the modules of their themes. */
export const readBuildPlugins = (root: string) =>
  evaluateConfig({
    root,
    config: path.join(root, "vuesho.config.ts"),
    isDev: false,
  }).getBuildPlugins();

export interface ProjectOptions {
  /** Plugins after those of `vuesho()`, like one that records what they compile a module to. */
  plugins?: PluginOption[];
  /** Registers the closing of the server. @defaultValue after the test */
  cleanup?: Cleanup;
  /**
   * Listens on a port, with Vite's watcher and its HMR, as `vuesho dev` does for a browser, at `resolvedUrls`.
   * @defaultValue false
   */
  listen?: boolean;
}

const createConfig = (root: string, options?: VueshoOptions, plugins: PluginOption[] = []) => ({
  root,
  configFile: false as const,
  plugins: [vuesho(options), plugins],
  logLevel: "silent" as const,
});

/**
 * Starts the dev server of a project as `vuesho dev` does, and closes it after the test, or with `cleanup`. Without
 * `listen`, it runs in middleware mode, without a port, a socket or a watcher. Its environments run the plugins over a
 * module, like `server.environments.ssr.transformRequest("/content/index.md")`. Nitro starts its dev worker with the
 * server, which loads the server of the site, and closing waits for it: a server costs about half a second in all.
 */
export async function startDev(
  root: string,
  options?: VueshoOptions,
  { plugins, cleanup = cleanupAfterTest, listen = false }: ProjectOptions = {},
) {
  // The package is a link outside the project, which the server reads as it reads a linked package of a site.
  const server = await createServer({
    ...createConfig(root, options, plugins),
    appType: listen ? "spa" : "custom",
    ...(!listen && { server: { middlewareMode: true, hmr: false, ws: false, watch: null } }),
  });
  if (listen) await server.listen();

  cleanup(async () => {
    // The optimizer of dependencies runs from the start of the server, and a run that closing doesn't wait for would
    // write into the project after it was removed.
    await server.environments.client.waitForRequestsIdle();
    await server.close();
  });

  return server;
}

/**
 * Serves the middlewares of a dev server on a port the system picks, until the test ends or `cleanup` runs, and returns
 * its origin, like `http://localhost:51234`.
 */
export async function listenDev(server: ViteDevServer, cleanup: Cleanup = cleanupAfterTest) {
  const http = createHttpServer(server.middlewares).listen(0);
  cleanup(
    () =>
      new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  await once(http, "listening");

  return `http://localhost:${(http.address() as AddressInfo).port}`;
}

/**
 * Creates the builder of a project as `vuesho build` does, with its output kept in memory. `builder.build()` builds an
 * environment, like `builder.build(builder.environments.ssr)`.
 */
export function createProjectBuilder(
  root: string,
  options?: VueshoOptions,
  { plugins }: Pick<ProjectOptions, "plugins"> = {},
) {
  return createBuilder({ ...createConfig(root, options, plugins), build: { write: false } });
}

/**
 * Sets up the Nitro module of the build on an object with the fields of Nitro that it reads, since a real Nitro would
 * build a whole site to run its hooks. `options` replace those of a server build of a site in `rootDir`, and the
 * module's hooks are returned by their names, like `hooks["vite:compile:before"]()`, with the modules it gives the
 * server by name, like `modules.get("nitro-options")`, and the warnings it logs.
 */
export function setupNitro<O extends object>(build: Build, options = {} as O) {
  const { rootDir = "/site" } = options as { rootDir?: string };

  const hooks: Record<string, (...args: never[]) => unknown> = {};
  const warnings: string[] = [];
  const nitro = {
    options: {
      dev: false,
      static: false,
      rootDir,
      routeRules: {},
      plugins: [] as string[],
      prerender: {} as Record<string, unknown>,
      layers: [{ cwd: rootDir, config: {} }] as {
        cwd: string;
        configFile?: string;
        config: object;
      }[],
      ...options,
    },
    hooks: { hook: (name: string, fn: (...args: never[]) => unknown) => (hooks[name] = fn) },
    logger: { success() {}, warn: (message: string) => void warnings.push(message) },
  };

  const modules = new Map<string, string>();
  (createBuildModule(build, modules).setup as (nitro: unknown) => void)(nitro);

  return { options: nitro.options, hooks, modules, warnings };
}
