import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test } from "vitest";
import { runVuesho } from "@vuesho/testing/cli";
import { scaffold, type CreateOptions } from "../src/create";

/** The package that lists the versions a site gets, which has them installed. */
const versions = fileURLToPath(new URL("../../create-vuesho-versions", import.meta.url));

/**
 * Creates a site in the temporary folder, with its dependencies linked to those of `create-vuesho-versions`, as an
 * install gives them: the packages of Vuesho from the repository, so `pnpm build` must run first.
 */
async function createSite(options: Omit<CreateOptions, "dir">) {
  const root = path.join(
    await realpath(await mkdtemp(path.join(tmpdir(), "create-vuesho-site-"))),
    "site",
  );
  onTestFinished(() => rm(path.dirname(root), { recursive: true, force: true }));
  await scaffold({ ...options, dir: root });
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  for (const name of [
    ...Object.keys(manifest.dependencies),
    ...Object.keys(manifest.devDependencies),
  ]) {
    const link = path.join(root, "node_modules", name);
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(path.join(versions, "node_modules", name), link);
  }
  return root;
}

/** Runs a script of Node, like a binary of a package, in the site. */
function run(root: string, script: string, args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8" });
  return { status: result.status, log: result.stdout + result.stderr };
}

const bin = (name: string, file: string) => path.join(versions, "node_modules", name, file);

/** The site's `types:check`: `vuesho prepare`, then `vue-tsc`. */
function expectTypes(root: string) {
  const prepare = runVuesho(["prepare"], { cwd: root });
  expect(prepare.status, prepare.log).toBe(0);
  const types = run(root, bin("vue-tsc", "bin/vue-tsc.js"), ["--noEmit"]);
  expect(types.status, types.log).toBe(0);
}

function expectBuilds(root: string) {
  const build = runVuesho(["build"], { cwd: root });
  expect(build.status, build.log).toBe(0);
  expect(existsSync(path.join(root, ".output/public/index.html"))).toBe(true);
  // Each page has its Open Graph image.
  expect(
    readdirSync(path.join(root, ".output/public")).filter((file) => file.endsWith(".webp")),
  ).not.toEqual([]);
  expectTypes(root);
}

test("a new site builds and type-checks", { timeout: 240_000 }, async () => {
  expectBuilds(await createSite({}));
});

test(
  "a site with a search service, an AI chat, two languages and Biome builds, type-checks and passes Biome",
  { timeout: 240_000 },
  async () => {
    const root = await createSite({
      search: "algolia",
      aiChat: "openrouter",
      i18n: true,
      linter: "biome",
    });
    expectBuilds(root);
    const lint = run(root, bin("@biomejs/biome", "bin/biome"), ["check"]);
    expect(lint.status, lint.log).toBe(0);
  },
);

test(
  "a site with Orama Cloud, LLMGateway and Oxlint builds, type-checks and passes Oxlint",
  { timeout: 240_000 },
  async () => {
    const root = await createSite({
      search: "orama-cloud",
      aiChat: "llmgateway",
      linter: "oxlint",
    });
    expectBuilds(root);
    const lint = run(root, bin("oxlint", "bin/oxlint"), []);
    expect(lint.status, lint.log).toBe(0);
  },
);

test(
  "a site with Inkeep, whose theme shows the sources of an answer, builds, type-checks and passes Biome",
  { timeout: 240_000 },
  async () => {
    const root = await createSite({ aiChat: "inkeep", linter: "biome" });
    expectBuilds(root);
    const lint = run(root, bin("@biomejs/biome", "bin/biome"), ["check"]);
    expect(lint.status, lint.log).toBe(0);
  },
);

test(
  "a site with Mixedbread, which searches on the server, builds and type-checks",
  { timeout: 240_000 },
  async () => {
    expectBuilds(await createSite({ search: "mixedbread" }));
  },
);

test("the configs of Meilisearch and Typesense type-check", { timeout: 240_000 }, async () => {
  expectTypes(await createSite({ search: "meilisearch" }));
  expectTypes(await createSite({ search: "typesense" }));
});
