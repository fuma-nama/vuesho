import path from "node:path";
import type { ViteDevServer } from "vite";
import { beforeAll, expect, test } from "vitest";
import { groupCleanup, listenDev, startDev, writeProject } from "@vuesho/testing/project";

// The tests share one site, whose page has a scoped style and a module style, and includes a file with a scoped style. The first page of a dev server compiles
// every module that renders it: with the default theme, about a hundred components of the UI, in 1.05 s on an idle
// machine, which passed the 5 s of a test under load. The site renders the page in a layout of its own, which leaves
// the styles of the page as they are, in 0.7 s, and it renders once, while the site starts, so a test reads its HTML.
let root: string;
let server: ViteDevServer;
let html: string;
beforeAll(async () => {
  const { cleanup, undo } = groupCleanup();
  root = await writeProject(
    {
      "content/index.md": `---
title: Page
---

<div :class="$style.note">

Scoped text.

</div>

<style scoped>
p { color: red }
</style>

<style module>
.note { color: blue }
</style>

<include>./_parts/box.md</include>
`,
      "content/_parts/box.md": `<div class="box">Box</div>

<style scoped>
.box { background: url("./bg.png") }
</style>
`,
      "content/_parts/bg.png": "png",
      "src/theme.ts": `import { defineTheme } from "vuesho/theme";
import Page from "./Page.vue";

export default defineTheme({ layouts: { default: Page } });
`,
      "src/Page.vue": `<script setup>
defineProps(["page"]);
</script>

<template><main><component :is="page.Content" /></main></template>
`,
    },
    cleanup,
  );
  server = await startDev(root, undefined, { cleanup });
  const origin = await listenDev(server, cleanup);
  html = await (await fetch(`${origin}/`)).text();
  return undo;
});

const style = async (query: string) =>
  (await server.environments.client.transformRequest(`/content/index.md?${query}`))!.code;

test("a scoped style scopes the page's elements and its CSS, and a module style is `$style`", async () => {
  const rendered = /<div class="([\w-]+)" data-v-(\w+)><p data-v-\2>Scoped text\.<\/p><\/div>/.exec(
    html,
  );
  expect(rendered).not.toBeNull();
  const [, note, scope] = rendered!;
  expect(await style("vuesho-style&index=0&scoped&lang.css")).toContain(
    JSON.stringify(`\np[data-v-${scope}] { color: red\n}\n`),
  );
  expect(await style("vuesho-style&index=1&lang.module.css")).toContain(
    JSON.stringify(`\n.${note} { color: blue\n}\n`),
  );
  // A stylesheet the browser loads with a `<link>` has `&direct` after the query, and is the CSS alone.
  expect(await style("vuesho-style&index=0&scoped&lang.css&direct")).toBe(
    `\np[data-v-${scope}] { color: red\n}\n`,
  );
});

test("a style of a page that has none fails, naming it", async () => {
  const id = `${path.join(root, "content/index.md")}?vuesho-style&index=5&lang.css`;
  await expect(style("vuesho-style&index=5&lang.css")).rejects.toThrow(
    `[Vuesho] ${id} is a style of a page that has none.`,
  );
});

test("a style maps to no line of its page, which it doesn't follow line by line", async () => {
  // Vite's CSS makes a map of its own from the compiled style, so the plugin's map is read alone. Rollup reads
  // `map: null` as code that didn't move, which maps each line to the line of the same number in the page.
  const { client } = server.environments;
  const plugin = client.plugins.find((each) => each.name === "vuesho:page-sub-modules")!;
  const transform = plugin.transform as {
    handler: (this: unknown, code: string, id: string) => Promise<{ map: unknown }>;
  };
  const id = `${path.join(root, "content/index.md")}?vuesho-style&index=0&scoped&lang.css`;
  const out = await transform.handler.call({ environment: client }, "p { color: red }", id);
  expect(out.map).toEqual({ mappings: "" });
});

test("a style of an included file is a module at its path, so its URLs resolve from it, scoped to the include's component", async () => {
  const page = /<p data-v-(\w+)>Scoped text\.<\/p>/.exec(html)?.[1];
  // Vue gives the root of a child component the scope of its parent too, after its own.
  const own = new RegExp(`<div class="box" data-v-(\\w+) data-v-${page}>Box</div>`).exec(html)?.[1];
  expect(own).toBeDefined();
  expect(own).not.toBe(page);
  const { code } = (await server.environments.client.transformRequest(
    "/content/_parts/box.md?vuesho-style&index=0&page=content%2Findex.md&scoped&lang.css",
  ))!;
  expect(code).toContain(`.box[data-v-${own}]`);
  expect(code).toContain("/content/_parts/bg.png");
});
