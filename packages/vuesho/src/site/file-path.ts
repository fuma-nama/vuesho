import path from "node:path";

/** A path of a file with `/`, as module ids and the files of a page write it, on Windows too. */
export const toPosixPath = (file: string): string => file.split(path.sep).join("/");

/**
 * Whether an error of the file system says that a path doesn't exist: no such file, or a part of the path that is a file
 * (`ENOTDIR`), which `existsSync()` and `statSync(path, { throwIfNoEntry: false })` read as missing too.
 */
export const isMissingPath = (error: unknown): boolean => {
  const { code } = error as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR";
};

/** The result of a read of the file system, or none for a file or a folder that doesn't exist. */
export async function ifExists<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }
}
