import { copyFile, mkdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { normalizePath } from "vite";
import { VueshoError } from "../site/error";
import { ifExists } from "../site/file-path";

/** The files and the folders that a built server reads by path, which its output holds at their paths from `base`. */
export interface ServerFiles {
  /** The real path of the folder that holds the root and every file, the root itself unless a file is outside it. */
  base: string;
  /** The files, by their paths from `base`. */
  files: string[];
  /** The folders that the server lists, by their paths from `base`, which the output holds even when empty. */
  folders: string[];
  /** The root, from `base`, where the server runs. */
  root: string;
}

/**
 * The files and the folders that a built server reads by path, which the plugins name with `serverFiles`, from the
 * root. The output holds them at their paths from the folder of the root and of every one, like the output of Next.js
 * holds a file of another package of a monorepo from `outputFileTracingRoot`
 * (https://nextjs.org/docs/app/api-reference/config/next-config-js/output#caveats). A folder brings none of its files,
 * which are named one by one.
 */
export async function listServerFiles(
  root: string,
  named: readonly string[],
): Promise<ServerFiles> {
  const real = await realpath(root);
  const files = new Set<string>();
  const folders = new Set<string>();
  for (const name of named) {
    const absolute = path.resolve(real, name);
    const info = await ifExists(stat(absolute));
    if (info?.isFile()) {
      files.add(await realpath(absolute));
    } else if (info?.isDirectory()) {
      folders.add(await realpath(absolute));
    } else {
      throw new VueshoError(
        `A plugin names "${name}" in \`serverFiles\`, which isn't a file or a folder of the project: name the files that the server reads, and the folders that it lists, from the folder the site runs in.`,
      );
    }
  }

  // The longest folder that holds the root and every file.
  const isOutside = (folder: string, file: string) => {
    const relative = path.relative(folder, file);
    return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  };
  let base = real;
  for (const file of [...files, ...folders]) {
    while (isOutside(base, file)) {
      const parent = path.dirname(base);
      if (parent === base) {
        throw new VueshoError(
          `The server reads "${file}", which has no folder in common with the root "${real}": move the file into the project.`,
        );
      }
      base = parent;
    }
  }

  // Vite's `normalizePath()` gives "." for the root itself.
  const fromBase = path.relative(base, real);
  const fromBaseOf = (file: string) => normalizePath(path.relative(base, file));
  return {
    base,
    files: Array.from(files, fromBaseOf),
    folders: Array.from(folders, fromBaseOf),
    root: fromBase && normalizePath(fromBase),
  };
}

/**
 * The folder where the server runs, the root in the server's output, from the chunk of `virtual:vuesho/build/files`,
 * which `renderChunk` writes.
 */
export const SERVER_ROOT = "__VUESHO_SERVER_ROOT__";

/**
 * The module `virtual:vuesho/build/files` of a built server on Node, which runs the server from the root in its output,
 * where the build copies the files of `serverFiles` (`copyServerFiles()`), as the standalone server of Next.js does
 * (`process.chdir(__dirname)`). The folder is found from the module's own URL, so it follows the output, like the copy
 * of a function that Vercel makes for a route. The files aren't assets of the bundle, since Nitro's Vite build drops
 * every asset but those of `new URL("./file", import.meta.url)` (`assetUrls(nitro, { dropOtherAssets: true })`).
 */
export const SERVER_FILES_MODULE = `import { fileURLToPath } from "node:url";\nprocess.chdir(fileURLToPath(new URL(${JSON.stringify(SERVER_ROOT)}, import.meta.url)));\n`;

/** Copies the files into the server's output, and makes the folders there, at their paths from `base`. */
export async function copyServerFiles({ base, files, folders }: ServerFiles, dir: string) {
  await Promise.all(folders.map((folder) => mkdir(path.join(dir, folder), { recursive: true })));
  await Promise.all(
    files.map(async (file) => {
      const to = path.join(dir, file);
      await mkdir(path.dirname(to), { recursive: true });
      await copyFile(path.join(base, file), to);
    }),
  );
}
