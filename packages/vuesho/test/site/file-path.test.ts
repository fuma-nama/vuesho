import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { ifExists } from "../../src/site/file-path";
import { createTempDir, writeFiles } from "@vuesho/testing/files";

test("a path that doesn't exist, or that goes through a file, reads as none, and any other error fails", async () => {
  const dir = await createTempDir();
  writeFiles(dir, { "a.txt": "a" });
  expect(await ifExists(stat(path.join(dir, "missing.txt")))).toBeUndefined();
  // `existsSync()` and `statSync(path, { throwIfNoEntry: false })` read this as missing too.
  expect(await ifExists(stat(path.join(dir, "a.txt/child")))).toBeUndefined();
  await expect(ifExists(readFile(dir))).rejects.toThrow("EISDIR");
});
