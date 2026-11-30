import { readFileSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BuildResult, Generate } from "./build";
import { VueshoError } from "../site/error";
import { BUILD_MODULES } from "../vite/state";
import { toPosixPath } from "../site/file-path";

export interface GenerateOptions {
  server: string;
  /** The folder of the built server, whose external imports resolve from where the build found them. */
  serverDir: string;
  output: string;
  subfolderIndex: boolean;
  /** Each import the built server leaves external, with the file to resolve it from. */
  externals: ReadonlyMap<string, string>;
  /** The files of the site that import each module of Nitro's runtime, by its specifier. */
  nitroImports?: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * The code of each build module that the server imports, by name (`BUILD_MODULES`), or a promise of it while the
   * build still produces it.
   */
  modules: ReadonlyMap<string, string | Promise<string>>;
}

/** A module of Nitro's runtime, which works only in the server that Nitro builds or runs. */
export const NITRO_RUNTIME = /^nitro(?:\/|$)/;

/** Why an import of Nitro's runtime fails where the server of the site runs without Nitro, with the fix. */
export function describeNitroUnavailable(
  specifier: string,
  files: Iterable<string>,
  where: string,
): string {
  const by = [...files];
  const importers =
    by.length > 0
      ? `${by.map((file) => `"${file}"`).join(", ")} ${by.length > 1 ? "import" : "imports"}`
      : "The server imports";

  return `${importers} "${specifier}", a module of Nitro's runtime, which ${where} runs without: read a value of the deployment from \`process.env\`, or import the module with \`await import("${specifier}")\` in code that runs only on a server, like the handler of a route that renders on demand.`;
}

/** The code of a module of the build by its id, without its query, which fails when the build doesn't have it yet. */
export function getBuildModuleCode<T>(modules: ReadonlyMap<string, T>, id: string): T {
  const code = modules.get(id.slice(BUILD_MODULES.length).split("?")[0]!);
  if (code === undefined)
    throw new VueshoError(`The server imports \`${id}\` before the build has it.`);

  return code;
}

// Node keeps an ES module by its URL for the life of the process, so each generation imports the built server with a
// query of its own, which a second build in the same process, like one started from a script, would otherwise find.
let generations = 0;

/**
 * Generates the files of a build with its built server, in the thread of the build, so the pages render in the memory
 * that the bundles of the build leave free. What the code of the site leaves running, like a timer, ends with the
 * process, which `vuesho build` ends once the build is done (`cli/run.ts`).
 */
export async function generate(options: GenerateOptions): Promise<BuildResult> {
  const { server, serverDir, output, subfolderIndex, externals } = options;
  const nitroImports = options.nitroImports ?? new Map();

  // The loader hooks that serve the build modules are synchronous, so a module whose code is still a promise, like
  // `image-sizes`, is awaited before the server is imported.
  const modules = new Map<string, string>();
  for (const [name, code] of options.modules) modules.set(name, await code);

  const built = pathToFileURL(serverDir + path.sep).href;
  const generation = String(++generations);

  // The URL of a module of this generation.
  const toGenerationUrl = (href: string) => {
    const url = new URL(href);
    url.searchParams.set("generation", generation);
    return url.href;
  };

  // Node resolves each external import of the server from the file that imported it (`serverDeps()` of `vite/nitro.ts`).
  // From the folder of the built server, Node wouldn't find a dependency of Vuesho, since pnpm installs it next to
  // Vuesho. A dependency resolves its own imports from itself, as Nitro's environment does, since one can import another
  // version of a package that the server imports too.
  const from = new Map([...externals].map(([id, file]) => [id, pathToFileURL(file).href]));
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith(BUILD_MODULES))
        return { url: toGenerationUrl(specifier), shortCircuit: true };
      if (!context.parentURL?.startsWith(built)) return nextResolve(specifier, context);

      // Nitro's runtime would give its stubs here, like an empty `useRuntimeConfig()`, which a generated file would keep.
      if (NITRO_RUNTIME.test(specifier)) {
        const files = nitroImports.get(specifier) ?? [];
        throw new VueshoError(
          describeNitroUnavailable(specifier, files, "the generation of the files"),
        );
      }

      const parentURL = from.get(specifier);
      if (parentURL) return nextResolve(specifier, { ...context, parentURL });

      const resolved = nextResolve(specifier, context);
      return resolved.url.startsWith(built)
        ? { ...resolved, url: toGenerationUrl(resolved.url) }
        : resolved;
    },
    // The modules of the build, from memory.
    load(url, context, nextLoad) {
      // The built server is ES modules in a folder of `node_modules`, where no `package.json` gives their type, so Node
      // would parse each one more time to detect its format.
      if (url.startsWith(built)) return nextLoad(url, { ...context, format: "module" });
      if (!url.startsWith(BUILD_MODULES)) return nextLoad(url, context);
      return { format: "module", source: getBuildModuleCode(modules, url), shortCircuit: true };
    },
  });

  try {
    const entry = (await import(toGenerationUrl(pathToFileURL(server).href))) as {
      generate: Generate;
    };
    const resolve = (file: string) => {
      const target = path.resolve(output, file);
      if (!target.startsWith(output + path.sep)) {
        throw new VueshoError(`The build writes "${file}", outside of the public output.`);
      }

      return target;
    };

    return await entry.generate(
      {
        async write(file, content) {
          const target = resolve(file);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, content);
        },
        read: (file) => readFileSync(resolve(file)),
        remove: (file) => rm(resolve(file)),
        async list() {
          const files: string[] = [];
          for (const entry of await readdir(output, { recursive: true, withFileTypes: true })) {
            if (!entry.isFile()) continue;
            files.push(toPosixPath(path.relative(output, path.join(entry.parentPath, entry.name))));
          }

          return files;
        },
      },
      { subfolderIndex },
    );
  } finally {
    hooks.deregister();
  }
}
