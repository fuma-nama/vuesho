import path from "node:path";

export const toPosixPath = (file: string): string => file.split(path.sep).join("/");

export const isMissingPath = (error: unknown): boolean => {
  const { code } = error as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR";
};

export async function ifExists<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }
}
