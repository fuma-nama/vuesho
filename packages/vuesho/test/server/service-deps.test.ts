import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { describe, expect, test } from "vitest";
import type { BuildResult } from "../../src/server/build";
import type { GenerateOptions } from "../../src/server/generate";
import { resolveBuiltFile } from "../../src/vite/deps";
import { writeFiles } from "@vuesho/testing/files";

// A build for Node runs the server's dependencies left out of the bundle, which `node-server.test.ts` builds with one
// of Vuesho, in a route and in a `build` hook. The generation of the files resolves them as its server does.
describe("the generation of the files of a build", () => {
  /**
   * Generates the files of a built server, in a thread of Node, whose loader resolves the imports of the server, rather
   * than Vitest's. Node can't find `dep` from the site, as when pnpm installs a dependency.
   */
  async function generate(externals: (dir: string) => [string, string][]) {
    const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-generate-")));
    const files = {
      // `dep` has a build for Node and one for Workers, and sits next to the package that imports it.
      "package/node_modules/dep/package.json": JSON.stringify({
        name: "dep",
        type: "module",
        exports: { workerd: "./workerd.js", node: "./node.js", default: "./default.js" },
      }),
      "package/node_modules/dep/workerd.js": 'export const runtime = "workerd";',
      "package/node_modules/dep/node.js": 'export const runtime = "node";',
      "package/node_modules/dep/default.js": 'export const runtime = "default";',
      "package/dist/index.js": 'export { runtime } from "dep";',
      // `other`, which the package installs too, has another version of `dep`, next to it.
      "package/node_modules/other/package.json": JSON.stringify({
        name: "other",
        type: "module",
        exports: "./index.js",
      }),
      "package/node_modules/other/index.js": 'export { runtime as own } from "dep";',
      "package/node_modules/other/node_modules/dep/package.json": JSON.stringify({
        name: "dep",
        type: "module",
        exports: "./index.js",
      }),
      "package/node_modules/other/node_modules/dep/index.js": 'export const runtime = "own";',
      "site/server/index.js": `import { runtime } from "dep";
import { own } from "other";
export async function generate(files) {
  await files.write("runtime.txt", runtime);
  await files.write("own.txt", own);
  return { paths: ["/runtime.txt", "/own.txt"], modules: [] };
}
`,
    };
    writeFiles(dir, files);
    const output = path.join(dir, "site/public");
    const options: GenerateOptions = {
      server: path.join(dir, "site/server/index.js"),
      serverDir: path.join(dir, "site/server"),
      output,
      subfolderIndex: true,
      externals: new Map(externals(dir)),
      modules: new Map(),
    };
    const worker = new Worker(
      `const { parentPort, workerData } = require("node:worker_threads");
import(workerData.module)
  .then(({ generate }) => generate(workerData.options))
  .then((result) => parentPort.postMessage(result));`,
      {
        eval: true,
        workerData: { module: pathToFileURL(resolveBuiltFile("generate")).href, options },
      },
    );
    try {
      const result = await new Promise<BuildResult>((resolve, reject) => {
        worker.once("message", resolve);
        worker.once("error", reject);
      });
      const read = (name: string) => {
        const file = path.join(output, name);
        return existsSync(file) ? readFileSync(file, "utf8") : undefined;
      };
      return { result, runtime: read("runtime.txt"), own: read("own.txt") };
    } finally {
      await worker.terminate();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test("resolves an external import of the server from its importer, for Node", async () => {
    expect(existsSync(resolveBuiltFile("generate")), "build the package first: pnpm build").toBe(
      true,
    );
    const { result, runtime, own } = await generate((dir) => [
      ["dep", path.join(dir, "package/dist/index.js")],
      ["other", path.join(dir, "package/dist/index.js")],
    ]);
    expect(result.paths).toEqual(["/runtime.txt", "/own.txt"]);
    expect(runtime).toBe("node");
    // A dependency resolves its own imports, of its own version of a package that the server imports too.
    expect(own).toBe("own");
  });

  test("leaves the other imports to Node, which doesn't find the dependency from the server", async () => {
    await expect(generate(() => [])).rejects.toMatchObject({ code: "ERR_MODULE_NOT_FOUND" });
  });

  test("a second build in the same process imports its own server, with the modules of its build", async () => {
    const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-generate-")));
    const server = path.join(dir, "server");
    mkdirSync(server);
    writeFileSync(
      path.join(server, "index.js"),
      'import { text } from "./chunk.js";\nimport note from "virtual:vuesho/build/note";\nexport async function generate(files) {\n  await files.write("text.txt", `${text} ${note}`);\n  return { paths: [], modules: [] };\n}\n',
    );
    writeFileSync(path.join(server, "chunk.js"), 'export const text = "first";');
    const options: GenerateOptions = {
      server: path.join(server, "index.js"),
      serverDir: server,
      output: path.join(dir, "public"),
      subfolderIndex: true,
      externals: new Map(),
      modules: new Map([["note", 'export default "first";\n']]),
    };
    // The second build changes a chunk of the server and a module of the build, as a build of a changed site does.
    const worker = new Worker(
      `const { parentPort, workerData } = require("node:worker_threads");
const { writeFileSync } = require("node:fs");
import(workerData.module).then(async ({ generate }) => {
  await generate(workerData.options);
  writeFileSync(workerData.chunk, 'export const text = "second";');
  workerData.options.modules.set("note", 'export default "second";\\n');
  await generate(workerData.options);
  parentPort.postMessage(null);
});`,
      {
        eval: true,
        workerData: {
          module: pathToFileURL(resolveBuiltFile("generate")).href,
          options,
          chunk: path.join(server, "chunk.js"),
        },
      },
    );
    try {
      await new Promise((resolve, reject) => {
        worker.once("message", resolve);
        worker.once("error", reject);
      });
      expect(readFileSync(path.join(dir, "public/text.txt"), "utf8")).toBe("second second");
    } finally {
      await worker.terminate();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
