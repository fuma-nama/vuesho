import {
  mkdirSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { HotPayload, ViteDevServer } from "vite";
import { beforeAll, expect, test, vi } from "vitest";
import { groupCleanup, startDev, writeProject } from "@vuesho/testing/project";

// A test waits for the watcher after each change, so it needs more time.
vi.setConfig({ testTimeout: 30_000 });

const pkg = path.resolve(import.meta.dirname, "../..");
const sanity = realpathSync(path.resolve(pkg, "../sanity"));
const files: Record<string, string> = {
  "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { title } from "./src/title";
import { list, read } from "./src/markdown-it";
import description from "./src/description.txt?raw";

const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(
    { name: "acme", theme: title },
    // a plugin whose theme is a module of a package built on Vuesho
    { name: "sanity-ui", theme: "@vuesho/sanity/theme" },
  )
  .config({
    site: { description: description.trim() },
    markdown: { markdownItPlugins: [read, list] },
  });
`,
  // Plugins of markdown-it that read files: `@read file` becomes the text of the file, and `@list folder` the names of
  // its files. Each adds what it read to the dependencies of the page.
  "src/markdown-it.ts": `import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const rule = (name, replace) => (md) =>
  md.core.ruler.after("inline", name, (state) => {
    for (const token of state.tokens) {
      const target = new RegExp(\`^@\${name} (\\\\S+)$\`).exec(token.type === "inline" ? token.content : "")?.[1];
      if (!target) continue;
      const resolved = path.resolve(path.dirname(state.env.file), target);
      state.env.dependencies.push(resolved);
      token.children = [Object.assign(new state.Token("text", "", 0), { content: replace(resolved) })];
    }
  });

export const read = rule("read", (file) => readFileSync(file, "utf8").trim());
export const list = rule("list", (folder) => \`Files: \${readdirSync(folder).sort().join(", ")}\`);
`,
  "src/title.ts": `export const title = "/src/acme.ts";\n`,
  "src/acme.ts": "export default {};\n",
  // The theme the config names after an edit, and a file for the query of another plugin. They are written before the
  // server starts, since the watcher may report a change late, after the test that made it.
  "src/other.ts": "export default {};\n",
  "src/note.txt": "Note.",
  // A file the config imports with a query, which the theme of the browser follows as an input of the config.
  "src/description.txt": "First.\n",
  "src/other-data.js": 'export default "other";\n',
  // A file that no module imports, whose classes the site's stylesheet has.
  "src/classes.ts": 'export const tone = "text-[#112233]";\n',
  "src/pages/about.vue": "<template><p>About</p></template>\n",
  "src/pages/options.vue": `<script setup>
import { definePage } from "vuesho/client";
definePage({ data: { title: "Options" } });
</script>
<template><p>Options</p></template>
`,
  "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
  "content/callout.md": "---\ntitle: Callout\n---\n\n<Callout>Hi</Callout>\n",
  "content/read.md": "---\ntitle: Read\n---\n\n@read ./read.txt\n",
  "content/read.txt": "Read.\n",
  "content/list.md": "---\ntitle: List\n---\n\n@list ./listed\n",
  "content/listed/a.txt": "",
  "content/meta.json": '{ "pages": ["index"] }\n',
  // A package built on Vuesho, whose UI imports dependencies of its own.
  "package.json": '{ "dependencies": { "@vuesho/sanity": "*" } }\n',
};
let root: string;
let server: ViteDevServer;
const sent: HotPayload[] = [];

beforeAll(async () => {
  const { cleanup, undo } = groupCleanup();
  root = await writeProject(files, cleanup);
  mkdirSync(path.join(root, "node_modules/@vuesho"));
  symlinkSync(sanity, path.join(root, "node_modules/@vuesho/sanity"));
  server = await startDev(root, undefined, {
    plugins: [
      {
        name: "probe",
        watchChange: (file) => void (reported.set(file, reportsOf(file) + 1), notify()),
      },
      {
        name: "data",
        enforce: "pre",
        load: (id) => (id.endsWith("?data") ? 'export default "other";\n' : undefined),
      },
    ],
    cleanup,
    listen: true,
  });
  const { client } = server.environments;
  const send = client.hot.send.bind(client.hot);
  client.hot.send = (payload: HotPayload) => {
    sent.push(payload);
    notify();
    send(payload);
  };
  const response = await fetch(new URL("/", server.resolvedUrls!.local[0]));
  expect(response.status).toBe(200);
  await client.transformRequest(`/@fs${path.join(pkg, "dist/site-app.js")}`);
  await client.transformRequest("virtual:vuesho/theme");
  await client.transformRequest("virtual:vuesho/routes");
  await client.transformRequest("/content/index.md");
  // The dependencies found on the way are optimized before the tests start, since a reload of Vite's optimizer would
  // disturb them.
  await client.waitForRequestsIdle();
  return undo;
});

const reported = new Map<string, number>();
const reportsOf = (file: string) => reported.get(file) ?? 0;
const waiting: (() => void)[] = [];
let lastEvent = 0;
const notify = () => {
  lastEvent = performance.now();
  waiting.splice(0).forEach((check) => check());
};

function until(holds: () => boolean, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${what} within 10 s`)), 10_000);
    const check = () => {
      if (!holds()) return void waiting.push(check);
      clearTimeout(timer);
      resolve();
    };
    check();
  });
}

async function quiet(ms: number): Promise<void> {
  lastEvent = performance.now();
  while (performance.now() - lastEvent < ms) {
    await new Promise((resolve) => setTimeout(resolve, ms - (performance.now() - lastEvent)));
  }
}

/**
 * Writes a file whole, as an editor saves it. A plain write can reach the watcher as two changes, its truncation and
 * its content, and a write that creates a file as an empty file added and then a change, so a test would count the
 * payloads of two changes. The temporary file is outside the root, which the watcher doesn't see.
 */
function save(file: string, content: string) {
  const whole = `${root}.${path.basename(file)}`;
  writeFileSync(whole, content);
  renameSync(whole, file);
}

/**
 * Collects what the browser gets for a change of a file. It waits until the watcher reports the change and, with
 * `expected`, until a payload matches it, then until the server is quiet, which is when a second reload would show.
 */
async function sentFor(
  file: string,
  change: () => void,
  expected?: (payload: HotPayload) => boolean,
): Promise<HotPayload[]> {
  sent.length = 0;
  reported.clear();
  change();
  await until(() => reportsOf(file) > 0, `report of ${path.relative(root, file)}`);
  if (expected) await until(() => sent.some(expected), "expected payload");
  await quiet(300);
  return [...sent];
}

const isReload = (payload: HotPayload) => payload.type === "full-reload";

/** Counts the full reloads the browser gets for a change of a file, which the watcher reports once. */
async function reloadsOf(file: string, change: () => void, count: number): Promise<number> {
  const payloads = await sentFor(file, change, count > 0 ? isReload : undefined);
  expect(reportsOf(file), `reports of ${path.relative(root, file)}`).toBe(1);
  return payloads.filter(isReload).length;
}

test("an edit of the config reloads the browser once, with the evaluation of the config", async () => {
  const theme = () =>
    server.environments.client.moduleGraph.getModuleById("\0virtual:vuesho/theme");
  expect(theme()?.transformResult?.code).toContain("/src/acme.ts");
  // The theme of the plugin is named in a file that the config imports.
  const title = path.join(root, "src/title.ts");
  expect(
    await reloadsOf(title, () => save(title, `export const title = "/src/other.ts";\n`), 1),
  ).toBe(1);
  await server.environments.client.transformRequest("virtual:vuesho/theme");
  expect(theme()?.transformResult?.code).toContain("/src/other.ts");
  const config = path.join(root, "vuesho.config.ts");
  expect(await reloadsOf(config, () => save(config, `${files["vuesho.config.ts"]}\n`), 1)).toBe(1);
});

// Nitro's dev worker reloads twice, for the module of `?raw` that only the server has and for the file that the browser
// has too, and the second reload runs the config again, keeping the modules that the first one loaded again.
test("an edit of a file the config imports with a query starts the site again with its collections", async () => {
  const file = path.join(root, "src/description.txt");
  const page = async () => (await fetch(new URL("/", server.resolvedUrls!.local[0]))).text();
  expect(await page()).toContain('<meta name="description" content="First.">');
  expect(await reloadsOf(file, () => save(file, "Second.\n"), 1)).toBe(1);
  expect(await page()).toContain('<meta name="description" content="Second.">');
});

test("an edit of a file whose classes only the site's stylesheet has updates the stylesheet, without a reload", async () => {
  const file = path.join(root, "src/classes.ts");
  const isStyleUpdate = (payload: HotPayload) =>
    payload.type === "update" && payload.updates.some((update) => update.path.endsWith(".css"));
  const payloads = await sentFor(
    file,
    () => save(file, 'export const tone = "text-[#445566]";\n'),
    isStyleUpdate,
  );
  expect(payloads.filter(isReload)).toEqual([]);
});

test("an edit of a module only the server has reloads the browser", async () => {
  const meta = path.join(root, "content/meta.json");
  expect(await reloadsOf(meta, () => save(meta, '{ "pages": ["index", "..."] }\n'), 1)).toBe(1);
});

test("an edit of the options of a custom page the browser has reloads it, one of its template updates it", async () => {
  const file = path.join(root, "src/pages/options.vue");
  expect((await fetch(new URL("/options", server.resolvedUrls!.local[0]))).status).toBe(200);
  await server.environments.client.transformRequest("/src/pages/options.vue");
  const source = files["src/pages/options.vue"]!;
  const update = await sentFor(
    file,
    () => save(file, source.replace("<p>Options", "<p>Edited")),
    (payload) => payload.type === "update",
  );
  expect(update.filter(isReload)).toEqual([]);
  await server.environments.client.transformRequest("/src/pages/options.vue");
  expect(
    await reloadsOf(file, () => save(file, source.replace('title: "Options"', 'title: "New"')), 1),
  ).toBe(1);
  const data = await fetch(new URL("/_vuesho/pages/options.json", server.resolvedUrls!.local[0]));
  expect(((await data.json()) as { pageData: { title: string } }).pageData.title).toBe("New");
});

test("a custom page added or removed reloads the browser, another file of the folder doesn't", async () => {
  const added = path.join(root, "src/pages/added.vue");
  expect(await reloadsOf(added, () => save(added, "<template><p>Added</p></template>\n"), 1)).toBe(
    1,
  );
  const routes = await server.environments.client.transformRequest("virtual:vuesho/routes");
  expect(routes?.code).toContain("/added");
  expect(await reloadsOf(added, () => unlinkSync(added), 1)).toBe(1);
  const helper = path.join(root, "src/pages/_helper.ts");
  expect(await reloadsOf(helper, () => save(helper, "export {};\n"), 0)).toBe(0);
  expect(await reloadsOf(helper, () => unlinkSync(helper), 0)).toBe(0);
});

test("a module of the query `?data` is another plugin's", async () => {
  const { ssr } = server.environments;
  // The other plugin loads the module that `src/other-data.js` has.
  const plain = (await ssr.transformRequest("/src/other-data.js"))!.code;
  expect((await ssr.transformRequest("/src/note.txt?data"))!.code).toBe(plain);
});

test("the dependencies of the theme of a plugin from a package built on Vuesho are pre-bundled from the start", async () => {
  const { depsOptimizer } = server.environments.client;
  // Vite found it from the theme, a file of the package outside the root, at its real path in the workspace.
  expect(Object.keys(depsOptimizer!.metadata.optimized)).toContain("@portabletext/vue");
});

test("an edit of a file a plugin of markdown-it reads updates the page that reads it", async () => {
  const page = async () =>
    (await server.environments.client.transformRequest("/content/read.md"))!.code;
  expect(await page()).toContain("Read.");
  const file = path.join(root, "content/read.txt");
  const payloads = await sentFor(
    file,
    () => save(file, "Edited.\n"),
    (payload) => payload.type === "update",
  );
  expect(payloads.filter(isReload)).toEqual([]);
  // Tailwind CSS reads the classes of the file too, so the stylesheet updates with the page.
  expect(
    payloads.flatMap((payload) =>
      payload.type === "update"
        ? payload.updates.flatMap((update) => (update.path.endsWith(".css") ? [] : [update.path]))
        : [],
    ),
  ).toEqual(["/content/read.md"]);
  expect(await page()).toContain("Edited.");
});

test("a file added to or removed from a folder a plugin of markdown-it reads updates the page that reads it", async () => {
  const page = async () =>
    (await server.environments.client.transformRequest("/content/list.md"))!.code;
  expect(await page()).toContain("Files: a.txt");
  const file = path.join(root, "content/listed/b.txt");
  const updated = (payloads: HotPayload[]) =>
    payloads.flatMap((payload) =>
      payload.type === "update" ? payload.updates.map((update) => update.path) : [],
    );
  const isPageUpdate = (payload: HotPayload) => updated([payload]).includes("/content/list.md");
  const added = await sentFor(file, () => save(file, ""), isPageUpdate);
  expect(added.filter(isReload)).toEqual([]);
  expect(await page()).toContain("Files: a.txt, b.txt");
  const removed = await sentFor(file, () => unlinkSync(file), isPageUpdate);
  expect(removed.filter(isReload)).toEqual([]);
  expect(await page()).toContain("Files: a.txt");
  expect(await page()).not.toContain("b.txt");
});
