import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createTempDir } from "@vuesho/testing/files";

const bin = fileURLToPath(new URL("../dist/bin.js", import.meta.url));

// These tests run the command from the build of the package, as `npm create` runs it, so `pnpm build` must run first.
function run(args: string[], cwd: string) {
  expect(existsSync(bin), "build the package first: pnpm build").toBe(true);
  // Without a terminal, the command asks nothing, as with `--yes`.
  const result = spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, log: result.stdout + result.stderr };
}

const tempDir = () => createTempDir("create-vuesho-bin-");

test("the command creates a site with the options it is given", async () => {
  const cwd = await tempDir();
  const { status, log } = run(
    ["my-docs", "--yes", "--no-install", "--no-git", "--search", "algolia", "--i18n"],
    cwd,
  );
  expect(status, log).toBe(0);
  const root = path.join(cwd, "my-docs");
  expect(readFileSync(path.join(root, "vuesho.config.ts"), "utf8")).toContain("algoliaPlugin({");
  expect(existsSync(path.join(root, "content/index.cn.md"))).toBe(true);
  expect(existsSync(path.join(root, ".git"))).toBe(false);
  expect(existsSync(path.join(root, "node_modules"))).toBe(false);
  // The next steps name the folder and the commands.
  expect(log).toContain("cd my-docs");
  expect(log).toContain("npm install");
});

test("the command refuses a value that isn't a choice, and a folder with files", async () => {
  const cwd = await tempDir();
  const wrong = run(["site", "--search", "elastic", "--no-install"], cwd);
  expect(wrong.status).toBe(1);
  expect(wrong.log).toContain(
    '--search takes default, orama-cloud, algolia, meilisearch, typesense, mixedbread, not "elastic".',
  );

  await writeFile(path.join(cwd, "notes.txt"), "mine");
  const files = run([".", "--no-install", "--no-git"], cwd);
  expect(files.status).toBe(1);
  expect(files.log).toContain("has files: pass --force to write the site into it.");
});

test("the command refuses a folder of a workspace's new package that has files, naming its flag", async () => {
  const cwd = await tempDir();
  await writeFile(path.join(cwd, "package.json"), JSON.stringify({ workspaces: ["docs"] }));
  await mkdir(path.join(cwd, "docs"));
  await writeFile(path.join(cwd, "docs/notes.txt"), "mine");
  const files = run([".", "--yes", "--no-install"], cwd);
  expect(files.status).toBe(1);
  expect(files.log).toContain("docs has files: pass --force to write the site into it.");
});
