import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, listen } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

// A site whose server reads files with `node:fs`, which a plugin of the site names in `serverFiles`: a source that reads
// its file when the site starts, a dynamic one that reads its file again on each request, as an OpenAPI source
// reads a local document, and a route that reads a file. With `SHARED_FILE`, it reads a file outside the root too, as a
// site in a monorepo reads a document of another package. The route of `uploads` lists a folder that holds no file,
// which `serverFiles` names as a folder. Every page renders on demand.
const files: Record<string, string> = {
  "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
  "data/started.json": '{ "title": "Started" }',
  "data/live.txt": "First",
  "data/plain.txt": "Plain",
  "vuesho.config.ts": `import { readdirSync, readFileSync } from "node:fs";
import { createSite, type Source } from "vuesho/config";
import { defineDocs } from "vuesho/content";

type Config = { pageData: { title: string }; metaData: {} };
const docs = defineDocs();
const read = (file: string) => readFileSync(file, "utf8");
const started: Source<Config> = {
  render: "static",
  files: () => [{ type: "page", path: "started.md", data: JSON.parse(read("data/started.json")) }],
};
const live: Source<Config> = {
  staleTime: 0,
  files: () => [{ type: "page", path: "live.md", data: { title: read("data/live.txt") } }],
};

const shared = process.env.SHARED_FILE ? read(process.env.SHARED_FILE) : "";

export default createSite({ docs: docs.toSource(), started, live }).plugins({
  name: "site:files",
  serverFiles: () => [
    "data/started.json",
    "data/live.txt",
    "data/plain.txt",
    "uploads",
    ...(process.env.SHARED_FILE ? [process.env.SHARED_FILE] : []),
  ],
  routes({ createApi }) {
    createApi({ path: "/api/shared", GET: () => new Response(shared) });
    createApi({ path: "/api/plain", GET: () => new Response(read("data/plain.txt")) });
    createApi({ path: "/api/uploads", GET: () => Response.json(readdirSync("uploads")) });
  },
});
`,
  "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { routeRules: { "/**": { prerender: false } } },
});
`,
};

// The fetch handler of a function, in a process of its own, since the server runs from the folder of its output. A
// step `file=text` writes a file of the folder between two requests.
const runner = `import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const [entry, ...steps] = process.argv.slice(2);
const mod = await import(pathToFileURL(entry).href);
const handler = mod.default?.fetch ?? mod.default;
const out = [];
for (const step of steps) {
  const [file, content] = step.split("=");
  if (content !== undefined) {
    writeFileSync(path.join(path.dirname(entry), file), content);
    continue;
  }
  const response = await handler.call(mod.default, new Request(new URL(step, "http://localhost")), {}, { waitUntil() {} });
  const text = await response.text();
  out.push(text.match(/<title>([^<]*)/)?.[1] ?? text);
}
console.log(JSON.stringify(out));
`;

let root: string;
let copies: string;
beforeAll(async () => {
  root = await createProject(files);
  mkdirSync(path.join(root, "uploads"));
  copies = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-server-copies-")));
  writeFileSync(path.join(copies, "runner.mjs"), runner);
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(copies, { recursive: true, force: true });
});

/** Builds the site for `preset`, and copies `folder` of its output alone, without the project. */
function buildAlone(preset: string, folder: string, env?: NodeJS.ProcessEnv): string {
  build(root, { NITRO_PRESET: preset, ...env });
  const copy = path.join(copies, preset);
  cpSync(path.join(root, folder), copy, { recursive: true });
  return copy;
}

/** Runs the steps on the handler of a copied function, and gives its answers and what it logged. */
function runFunction(entry: string, steps: string[]): { answers: unknown[]; log: string } {
  const { stdout, stderr, status } = spawnSync(
    process.execPath,
    [path.join(copies, "runner.mjs"), entry, ...steps],
    { encoding: "utf8" },
  );
  expect(status, stderr).toBe(0);
  return { answers: JSON.parse(stdout), log: stderr };
}

const steps = ["/started", "/live", "/api/plain", "data/live.txt=Second", "/live"];
const answers = ["Started", "First", "Plain", "Second"];

test("a Node server reads the files of `serverFiles` from its output alone, and a dynamic source sees an edit there", async () => {
  // A file of another folder of the system's temporary folder, which holds the project too.
  const shared = path.join(copies, "shared/document.txt");
  mkdirSync(path.dirname(shared));
  writeFileSync(shared, "Shared");
  const env = { SHARED_FILE: path.relative(root, shared) };
  const copy = buildAlone("node-server", ".output", env);
  const url = await listen([path.join(copy, "server/index.mjs")], env);
  const title = async (page: string) =>
    (await (await fetch(new URL(page, url))).text()).match(/<title>([^<]*)/)?.[1];

  expect(await title("/started")).toBe("Started");
  expect(await title("/live")).toBe("First");
  expect(await (await fetch(new URL("/api/plain", url))).text()).toBe("Plain");
  expect(await (await fetch(new URL("/api/shared", url))).text()).toBe("Shared");
  expect(await (await fetch(new URL("/api/uploads", url))).json()).toEqual([]);
  const own = path.join(copy, "server", path.basename(root));
  writeFileSync(path.join(own, "data/live.txt"), "Second");
  expect(await title("/live")).toBe("Second");
}, 120_000);

test("a Vercel function reads the files of `serverFiles` from its folder alone", () => {
  const copy = buildAlone("vercel", ".vercel/output/functions/__server.func");
  const { handler } = JSON.parse(readFileSync(path.join(copy, ".vc-config.json"), "utf8"));
  expect(runFunction(path.join(copy, handler), steps).answers).toEqual(answers);
}, 120_000);

test("a Netlify function reads the files of `serverFiles` from its folder alone", () => {
  const copy = buildAlone("netlify", ".netlify/v1/functions/server");
  expect(runFunction(path.join(copy, "server.mjs"), steps).answers).toEqual(answers);
}, 120_000);

test("a Cloudflare Worker has the files of `serverFiles` as modules, which `node:fs` reads", () => {
  build(root, { NITRO_PRESET: "cloudflare-module" });
  const server = path.join(root, ".output/server");
  for (const file of ["data/started.json", "data/live.txt", "data/plain.txt"]) {
    expect(readFileSync(path.join(server, file), "utf8")).toBe(files[file]);
  }
  const wrangler = JSON.parse(readFileSync(path.join(server, "wrangler.json"), "utf8"));
  expect(wrangler.rules).toContainEqual({
    type: "Data",
    globs: expect.arrayContaining(["data/started.json", "data/live.txt", "data/plain.txt"]),
  });
}, 120_000);
