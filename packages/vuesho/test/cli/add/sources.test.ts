import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createTempDir, writeFiles } from "@vuesho/testing/files";
import { add } from "../../../src/cli/add/add";
import type { Project } from "../../../src/cli/add/project";

// A package installed from npm ships its build, not its sources, so `vuesho add` downloads them from the tag of its
// version on GitHub. A server on a free port stands in for `raw.githubusercontent.com`.

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

/** The sources of the package in its repository, at `packages/ui` of `acme/ui`. */
const sources: Record<string, string> = {
  "src/ui/card/index.ts": 'export { default as Card } from "./Card.vue";\n',
  "src/ui/card/Card.vue":
    '<script setup lang="ts">\nimport { cx } from "../utils";\n</script>\n\n<template><div :class="cx()" /></template>\n',
  "src/ui/utils/index.ts": 'export { cx } from "./cx";\n',
  "src/ui/utils/cx.ts": 'export const cx = () => "card";\n',
  "src/ui/banner/index.ts": 'export const Banner = "banner";\n',
};

/** The package as npm installs it: its build, whose list names its sources, the imports of each, and its exports. */
async function installedPackage(): Promise<string> {
  const dir = await createTempDir("vuesho-installed-");
  writeFiles(dir, {
    "package.json": JSON.stringify({
      name: "@acme/ui",
      version: "1.2.3",
      repository: {
        type: "git",
        url: "git+https://github.com/acme/ui.git",
        directory: "packages/ui",
      },
    }),
    "dist/ui-sources.json": JSON.stringify({
      files: {
        "ui/card/index.ts": { "./Card.vue": "ui/card/Card.vue" },
        "ui/card/Card.vue": { "../utils": "ui/utils/index.ts" },
        "ui/utils/index.ts": { "./cx": "ui/utils/cx.ts" },
        "ui/utils/cx.ts": {},
        "ui/banner/index.ts": {},
      },
      exports: { "./ui/card": "ui/card/index.ts", "./ui/banner": "ui/banner/index.ts" },
    }),
  });
  return dir;
}

/** Serves the sources at the tag of the version, recording each path it is asked for. */
async function serve(tag = "@acme/ui@1.2.3"): Promise<{ url: string; requested: string[] }> {
  const requested: string[] = [];
  const prefix = `/acme/ui/refs/tags/${tag}/packages/ui/`;
  const server = createServer((request, response) => {
    const url = decodeURIComponent(request.url ?? "");
    requested.push(url);
    const file = url.startsWith(prefix) ? sources[url.slice(prefix.length)] : undefined;
    if (file === undefined) {
      response.writeHead(404).end("404: Not Found");
      return;
    }
    response.end(file);
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, requested };
}

const project = async (packageDir: string, filesUrl: string): Promise<Project> => {
  const root = await createTempDir("vuesho-site-");
  return { root, packageName: "@acme/ui", packageDir, uiDir: path.join(root, "src/ui"), filesUrl };
};

test("the sources of an installed package come from the tag of its version, only those of the modules a copy needs", async () => {
  const { url, requested } = await serve();
  const target = await project(await installedPackage(), url);
  const { written, along } = await add(target, ["card"]);

  const dir = path.join(target.uiDir, "@acme/ui");
  expect(written.sort()).toEqual(
    ["card/Card.vue", "card/index.ts", "utils/cx.ts", "utils/index.ts"].map((file) =>
      path.join(dir, file),
    ),
  );
  expect(readFileSync(path.join(dir, "card/Card.vue"), "utf8")).toBe(
    sources["src/ui/card/Card.vue"],
  );
  // The private module the card imports comes with it, its re-exporting `index.ts` too, and the other public module isn't
  // downloaded.
  expect([...along]).toEqual(["utils"]);
  expect(requested.sort()).toEqual(
    [
      "src/ui/card/Card.vue",
      "src/ui/card/index.ts",
      "src/ui/utils/cx.ts",
      "src/ui/utils/index.ts",
    ].map((file) => `/acme/ui/refs/tags/@acme/ui@1.2.3/packages/ui/${file}`),
  );
});

test("a version without its tag fails before writing, naming the version, the URL and the fix", async () => {
  const { url } = await serve("@acme/ui@1.2.2");
  const target = await project(await installedPackage(), url);
  await expect(add(target, ["card"])).rejects.toThrow(
    `${url}/acme/ui/refs/tags/@acme/ui@1.2.3/packages/ui/src/ui/card/Card.vue is not found: the tag @acme/ui@1.2.3 or the file is missing. \`vuesho add\` downloads the sources of @acme/ui 1.2.3 from the tag @acme/ui@1.2.3 of github.com/acme/ui. Run it online, or in a checkout of the repository at that tag, whose \`src/ui\` it reads.`,
  );
  expect(existsSync(target.uiDir)).toBe(false);
});

test("without a network, the copy fails and leaves the project as it was", async () => {
  // A port that nothing listens on once the server closes.
  const { url } = await serve();
  await new Promise((done) => servers.pop()!.close(done));
  const target = await project(await installedPackage(), url);
  await expect(add(target, ["card"])).rejects.toThrow(/can't be reached .*Run it online/);
  expect(existsSync(target.uiDir)).toBe(false);
});
