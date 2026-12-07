import { readFileSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BuildResult, Generate } from "./build";
import { VueshoError } from "../site/error";
import { BUILD_MODULES } from "../vite/state";
import { escapeSitePath, unescapeSitePath } from "../routes/paths";
import { toPosixPath } from "../site/file-path";

export interface GenerateOptions {
  server: string;
  serverDir: string;
  output: string;
  subfolderIndex: boolean;
  externals: ReadonlyMap<string, string>;
  nitroImports?: ReadonlyMap<string, ReadonlySet<string>>;
  modules: ReadonlyMap<string, string | Promise<string>>;
}

export const NITRO_RUNTIME = /^nitro(?:\/|$)/;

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

export function getBuildModuleCode<T>(modules: ReadonlyMap<string, T>, id: string): T {
  const code = modules.get(id.slice(BUILD_MODULES.length).split("?")[0]!);
  if (code === undefined) {
    throw new VueshoError(`The server imports \`${id}\` before the build has it.`);
  }

  return code;
}

// Node keeps an ES module by its URL for the life of the process.
let generations = 0;

export async function generate(options: GenerateOptions): Promise<BuildResult> {
  const { server, serverDir, output, subfolderIndex, externals } = options;
  const nitroImports = options.nitroImports ?? new Map();

  // The loader hooks that serve the build modules are synchronous, so a module whose code is still a promise, like
  // `image-sizes`, is awaited before the server is imported.
  const modules = new Map<string, string>();
  for (const [name, code] of options.modules) modules.set(name, await code);

  const built = pathToFileURL(serverDir + path.sep).href;
  const generation = String(++generations);

  const toGenerationUrl = (href: string) => {
    const url = new URL(href);
    url.searchParams.set("generation", generation);
    return url.href;
  };

  // From the folder of the built server, Node wouldn't find a dependency of Vuesho, which pnpm installs next to Vuesho.
  const from = new Map([...externals].map(([id, file]) => [id, pathToFileURL(file).href]));
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith(BUILD_MODULES)) {
        return { url: toGenerationUrl(specifier), shortCircuit: true };
      }
      if (!context.parentURL?.startsWith(built)) return nextResolve(specifier, context);

      // Nitro's runtime would give its stubs here, like an empty `useRuntimeConfig()`, which a generated file would
      // keep.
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
      const target = path.resolve(output, unescapeSitePath(file));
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
            const file = toPosixPath(
              path.relative(output, path.join(entry.parentPath, entry.name)),
            );
            files.push(escapeSitePath(file));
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
