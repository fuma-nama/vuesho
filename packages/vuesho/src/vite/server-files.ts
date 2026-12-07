import { copyFile, mkdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { normalizePath } from "vite";
import { VueshoError } from "../site/error";
import { ifExists } from "../site/file-path";

export interface ServerFiles {
  base: string;
  files: string[];
  folders: string[];
  root: string;
}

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

export const SERVER_ROOT = "__VUESHO_SERVER_ROOT__";

// Nitro's Vite build drops every asset but those of `new URL("./file", import.meta.url)`
// (`assetUrls(nitro, { dropOtherAssets: true })`).
export const SERVER_FILES_MODULE = `import { fileURLToPath } from "node:url";\nprocess.chdir(fileURLToPath(new URL(${JSON.stringify(SERVER_ROOT)}, import.meta.url)));\n`;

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
