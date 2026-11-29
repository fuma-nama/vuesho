import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ViteDevServer } from "vite";
import { beforeAll, expect, test, vi } from "vitest";
import { groupCleanup, startDev, writeProject } from "@vuesho/testing/project";

// A test waits for the dev server to apply each change, so it needs more time.
vi.setConfig({ testTimeout: 60_000 });

// The banner of every page, whose label the theme also gives the app, where the component of the home page reads it, in
// the page and in its outputs.
const banner = (label: string) => `<script>
export default { label: "${label}" };
</script>

<template>
  <p id="probe-banner">Banner {{ $options.label }}</p>
</template>
`;

const theme = `import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";
import Banner from "./Banner.vue";

export default defineTheme({
  extends: defaultTheme,
  slots: { "layout-top": Banner },
  head: [{ tag: "meta", attrs: { name: "probe", content: "first" } }],
  enhanceApp({ app }) {
    app.provide("probe:label", Banner.label);
  },
});
`;

const files: Record<string, string> = {
  "vuesho.config.ts": `import { appendFileSync } from "node:fs";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { name } from "./src/name";

const docs = defineDocs();
// Each start of the site writes "init" with an id of its own, and "abort" with the id once its runtime is aborted.
const log = (line) => appendFileSync(new URL("./starts.log", import.meta.url), \`\${line}\\n\`);

export default createSite(docs.toSource())
  .plugins({
    name: "probe",
    init() {
      const id = Math.random().toString(36).slice(2, 8);
      log(\`init \${id}\`);
      this.signal.addEventListener("abort", () => log(\`abort \${id}\`));
    },
    routes({ createApi }) {
      // The Markdown of the home page, from its outputs.
      createApi({
        path: "/probe.json",
        GET: async () => Response.json(await this.getPageText(this.getPage("/"))),
      });
    },
  })
  .config({ site: { name } });
`,
  "src/name.ts": 'export const name = "Acme";\n',
  "src/theme.ts": theme,
  "src/Banner.vue": banner("Old"),
  "src/components/content/Label.vue": `<script setup>
import { inject } from "vue";

const label = inject("probe:label");
</script>

<template><slot :text="label" /></template>
`,
  "src/pages/about.vue": "<template><p>About</p></template>\n",
  "content/index.md":
    '---\ntitle: Home\n---\n\n<Label v-slot="{ text }">\n\nLabel: {{ text }}\n\n</Label>\n',
};

let root: string;
let server: ViteDevServer;

beforeAll(async () => {
  const { cleanup, undo } = groupCleanup();
  root = await writeProject(files, cleanup);
  server = await startDev(root, undefined, { cleanup, listen: true });
  return undo;
}, 60_000);

const get = async (url: string) =>
  (await fetch(new URL(url, server.resolvedUrls!.local[0]))).text();

/** The lines of the log of the starts of the site. */
const readLog = () => readFileSync(path.join(root, "starts.log"), "utf8").trim().split("\n");

/** The ids of the starts whose runtime runs. */
function listRunning() {
  const lines = readLog();
  const ids = lines.filter((line) => line.startsWith("init ")).map((line) => line.slice(5));
  return ids.filter((id) => !lines.includes(`abort ${id}`));
}

/** Writes a file whole, as an editor saves it, so the watcher reports one change. */
function save(file: string, content: string) {
  const whole = `${root}.${path.basename(file)}`;
  writeFileSync(whole, content);
  renameSync(whole, path.join(root, file));
}

/** Requests `url` until its response has `text`, once the dev server applied a change. */
const untilServed = (url: string, text: string) =>
  vi.waitFor(async () => expect(await get(url)).toContain(text), {
    timeout: 20_000,
    interval: 250,
  });

test("an edit of a component or of the theme keeps the start of the site, and its pages show the new theme", async () => {
  await untilServed("/", "Banner Old");
  const log = readLog();
  expect(listRunning()).toHaveLength(1);

  save("src/Banner.vue", banner("New"));
  await untilServed("/", "Banner New");
  save("src/theme.ts", theme.replace('"first"', '"second"'));
  await untilServed("/", '<meta name="probe" content="second">');
  expect(readLog()).toEqual(log);
});

test("the outputs of a page render with the new theme after an edit of a component", async () => {
  await untilServed("/probe.json", "Label: New");
  const log = readLog();

  save("src/Banner.vue", banner("Newer"));
  await untilServed("/", "Banner Newer");
  expect(await get("/probe.json")).toContain("Label: Newer");
  expect(readLog()).toEqual(log);
});

test("an edit of the config aborts the runtime of the site, and the new start serves", async () => {
  const [before] = listRunning();

  save("src/name.ts", 'export const name = "Other";\n');
  await untilServed("/", "Other");
  const running = listRunning();
  expect(running).toHaveLength(1);
  expect(running).not.toContain(before);
});

test("a custom page added starts the site again, and an edit of a page's template keeps the start", async () => {
  const [before] = listRunning();
  save("src/pages/added.vue", "<template><p>Added</p></template>\n");
  await untilServed("/added", "<p>Added</p>");
  const [after] = listRunning();
  expect(listRunning()).toHaveLength(1);
  expect(after).not.toBe(before);

  const log = readLog();
  save("src/pages/about.vue", "<template><p>Edited</p></template>\n");
  await untilServed("/about", "<p>Edited</p>");
  expect(readLog()).toEqual(log);
});

test("closing the dev server aborts the runtime of the site", async () => {
  await get("/");
  expect(listRunning()).toHaveLength(1);
  await server.environments.client.waitForRequestsIdle();
  await server.close();
  await vi.waitFor(() => expect(listRunning()).toEqual([]), { timeout: 10_000 });
});
