// The files and the environment of a test, for the tests of any package, without a site of Vuesho.
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { onTestFinished, vi } from "vitest";

/** Writes `files` in `dir`, each at its path from it, with the folders it needs. */
export function writeFiles(dir: string, files: Record<string, string | Uint8Array>): void {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  }
}

/** A folder of its own under the system's temporary folder, by its real path, removed after the test. */
export async function createTempDir(prefix = "vuesho-test-"): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), prefix)));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Clears the variables of git for the test, like the `GIT_DIR` that a rebase or a hook running the tests sets, which
 * would lead the git commands of a test to the repository of the package.
 */
export function clearGitEnv(): void {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("GIT_")) vi.stubEnv(name, undefined);
  }
}
