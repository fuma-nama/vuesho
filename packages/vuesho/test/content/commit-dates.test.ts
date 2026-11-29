import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, onTestFinished, test, vi } from "vitest";
import { readLastCommitDates } from "../../src/content/collections";
import { clearGitEnv } from "@vuesho/testing/files";

const run = promisify(execFile);

/** A folder of its own under the temporary folder, removed after the test. */
async function folder() {
  const dir = await mkdtemp(path.join(tmpdir(), "vuesho-git-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("reads when each file last changed from one git log, and the failure of git outside a repository", async () => {
  clearGitEnv();
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const dir = await folder();
  const git = (...args: string[]) =>
    run("git", args, {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z",
        GIT_COMMITTER_DATE: "2026-05-06T00:00:00Z",
      },
    });
  await mkdir(path.join(dir, "content/guide"), { recursive: true });
  await writeFile(path.join(dir, "content/guide/install.mdx"), "Install");
  await writeFile(path.join(dir, "outside.mdx"), "Outside");
  await git("init", "-q");
  await git("add", ".");
  await git("-c", "user.name=a", "-c", "user.email=a@b.c", "commit", "-q", "-m", "first");
  await writeFile(path.join(dir, "content/new.mdx"), "Not committed");

  const content = path.join(dir, "content");
  expect(await readLastCommitDates(content)).toEqual({
    dates: new Map([[path.join(content, "guide/install.mdx"), "2026-01-02T03:04:05.000Z"]]),
  });

  // Git stops looking for a repository at the folder above this one, which may be inside a repository.
  const outside = await folder();
  vi.stubEnv("GIT_CEILING_DIRECTORIES", path.dirname(outside));
  const { dates, failure } = await readLastCommitDates(outside);
  expect(dates).toEqual(new Map());
  expect(failure).toMatch(/^fatal: not a git repository/);
});
