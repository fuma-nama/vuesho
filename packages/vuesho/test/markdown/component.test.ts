import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, expect, test } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { compileComponent } from "../../src/markdown/vite/component";

// A generated component compiles with `compileScript` and `compileTemplate`, and renders as Vue renders an SFC. A build
// inlines its template into `setup()`, and development keeps a separate render function.

// Each test writes its modules into a folder of its own under the temporary folder.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "vuesho-component-"));
  return () => rmSync(dir, { recursive: true, force: true });
});

const page = {
  scripts: `<script>\nexport const toc = [{ url: "#a" }];\n</script>\n<script setup>\nimport { h as _h } from "vue"\nconst Box = (_, { slots }) => _h("section", slots.default?.())\nconst _hl0 = "<span class=\\"line\\">const a = 1;</span>"\n</script>\n`,
  template: `<h2 id="a">Title</h2>\n<Box><pre><code v-html="_hl0"></code></pre></Box>\n<p>{{ toc.length }} heading</p>`,
};
const options = {
  filename: "/site/content/page.mdx",
  id: "abcd1234",
  module: "content/page.mdx",
  isProd: true,
};

async function load(code: string, name: string) {
  const file = path.join(dir, name);
  writeFileSync(file, code);
  return import(pathToFileURL(file).href);
}

const html =
  '<!--[--><h2 id="a">Title</h2><section><pre><code><span class="line">const a = 1;</span></code></pre></section><p>1 heading</p><!--]-->';

for (const isProd of [true, false]) {
  const mode = isProd ? "a build" : "development";

  test(`the server's module renders the component, with the exports of its scripts, in ${mode}`, async () => {
    const { code } = compileComponent(page, { ...options, isProd, ssr: true });
    const mod = await load(code, `server-${isProd}.mjs`);
    expect(mod.toc).toEqual([{ url: "#a" }]);
    expect(await renderToString(createSSRApp({ render: () => h(mod.default) }))).toBe(html);
  });

  test(`the browser's module renders the component in ${mode}`, async () => {
    const { code } = compileComponent(page, { ...options, isProd, ssr: false });
    const mod = await load(code, `client-${isProd}.mjs`);
    // The server renders a component without a server render function from its virtual DOM.
    expect(await renderToString(createSSRApp({ render: () => h(mod.default) }))).toBe(html);
  });

  test(`an error of the template names the file and its place in the template, in ${mode}`, () => {
    const broken = { ...page, template: "<p>{{ toc.length }}</p>\n<p>" };
    for (const ssr of [true, false]) {
      expect(() => compileComponent(broken, { ...options, isProd, ssr })).toThrow(
        /^\/site\/content\/page\.mdx: Element is missing end tag\. \(template 2:1\)$/,
      );
    }
  });
}

test("the server's component adds its module, by its id from the root, to the `modules` of the SSR context", async () => {
  const mod = await load(compileComponent(page, { ...options, ssr: true }).code, "modules.mjs");
  const context: { modules?: Set<string> } = {};
  await renderToString(createSSRApp({ render: () => h(mod.default) }), context);
  expect(context.modules).toEqual(new Set(["content/page.mdx"]));
  expect(compileComponent(page, { ...options, ssr: false }).code).not.toContain("useSSRContext");
});

test("a scoped style among its scripts scopes the template, and `v-bind()` of a style reads the component", async () => {
  const scoped = {
    scripts: `<script setup>\nconst color = "red";\n</script>\n<style scoped>\np { color: v-bind(color) }\n</style>\n`,
    template: "<p>Red</p>",
  };
  const mod = await load(compileComponent(scoped, { ...options, ssr: true }).code, "scoped.mjs");
  const html = await renderToString(createSSRApp({ render: () => h(mod.default) }));
  // In production, `compileStyle` names the variable with a hash.
  expect(html).toMatch(/^<p style="--v\w+:red;" data-v-abcd1234>Red<\/p>$/);
  const { code } = compileComponent(scoped, { ...options, ssr: false });
  expect(code).toContain("__scopeId");
});
