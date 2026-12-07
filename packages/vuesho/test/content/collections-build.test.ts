import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { build, listen } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

const marker = (name: string) =>
  `(md) => md.core.ruler.push("marker", (state) => { const token = new state.Token("html_block", "", 0); token.content = "<p>Compiled for ${name}.</p>\\n"; state.tokens.push(token); })`;

const markers = (text: string) =>
  [...text.matchAll(/Compiled for (\w+)\./g)].map((match) => match[1]);

const moduleOf = (html: string) => /"module":"([^"]+)"/.exec(html)?.[1];

test(
  "a file in two collections is a page of each under the base path, with the options of each, which the build generates or the server renders on demand",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "package.json": JSON.stringify({ type: "module" }),
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker("docs")}] }) } });
const notes = defineCollections({ type: "doc", dir: "content/notes", markdown: () => ({ markdownItPlugins: [${marker("notes")}] }) });

export default createSite({ docs: docs.toSource(), notes: notes.toSource({ baseDir: "archive" }) });
`,
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  base: "/base/",
  plugins: [vuesho()],
  nitro: { routeRules: { "/archive/**": { prerender: false } } },
});
`,
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "content/notes/hello.md":
        "---\ntitle: Hello\n---\n\nHello.\n\n<style scoped>\np { color: red; }\n</style>\n",
      "content/notes/other.md": "---\ntitle: Other\n---\n\n[Hello](./hello.md)\n",
    });
    build(root);
    const generated = readFileSync(
      path.join(root, ".output/public/notes/hello/index.html"),
      "utf8",
    );
    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const response = await fetch(new URL("/base/archive/hello", url));
    expect(response.status).toBe(200);
    const rendered = await response.text();
    expect(markers(generated)).toEqual(["docs"]);
    expect(markers(rendered)).toEqual(["notes"]);

    const link = (html: string) => /<a [^>]*href="([^"]+)"[^>]*>Hello<\/a>/.exec(html)?.[1];
    expect(
      link(readFileSync(path.join(root, ".output/public/notes/other/index.html"), "utf8")),
    ).toBe("/base/notes/hello");
    expect(link(await (await fetch(new URL("/base/archive/other", url))).text())).toBe(
      "/base/archive/hello",
    );

    const modules = [moduleOf(generated)!, moduleOf(rendered)!];
    expect(modules.every((module) => module.startsWith("/base/"))).toBe(true);
    expect(modules[0]).not.toBe(modules[1]);
    const codes = await Promise.all(
      modules.map(async (module) => {
        const code = await fetch(new URL(module, url));
        expect(code.status).toBe(200);
        return code.text();
      }),
    );
    expect(codes.map(markers)).toEqual([["docs"], ["notes"]]);
  },
);

test(
  "an icon that a meta file or a page makes in code renders in the sidebar",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "package.json": JSON.stringify({ type: "module" }),
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

export default createSite(defineDocs().toSource());
`,
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "content/guide/meta.ts": `import { h } from "vue";

export default { title: "Guide", icon: () => h("svg", { "data-icon": "folder" }) };
`,
      "content/guide/install.md": `---
title: Install
---

<script lang="ts">
import { h } from "vue";

export const frontmatter = { icon: () => h("svg", { "data-icon": "page" }) };
</script>

Install.
`,
    });
    build(root);

    const html = readFileSync(path.join(root, ".output/public/guide/install/index.html"), "utf8");
    expect(html).toContain('data-icon="folder"');
    expect(html).toContain('data-icon="page"');
  },
);

test(
  "a collection whose options differ on the server from those of the build fails when the server starts, naming the fix",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "package.json": JSON.stringify({ type: "module" }),
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs({ dir: process.env.DOCS_DIR ?? "content" });

export default createSite(docs.toSource());
`,
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
    });
    build(root);

    const { TEST: _, ...env } = process.env;
    const server = spawn(process.execPath, [path.join(root, ".output/server/index.mjs")], {
      env: { ...env, PORT: "0", DOCS_DIR: "other" },
    });
    onTestFinished(() => void server.kill());
    let output = "";
    server.stdout.on("data", (data) => (output += data));
    server.stderr.on("data", (data) => (output += data));
    await vi.waitFor(() => expect(output).toMatch(/http:\/\/localhost:\d+\//));
    const url = /http:\/\/localhost:\d+\//.exec(output)![0];

    expect((await fetch(new URL("/missing", url))).status).toBe(500);
    await vi.waitFor(() =>
      expect(output).toContain(
        '[Vuesho] `defineDocs()` of the folder "other" gives a collection that the build didn\'t read. The build reads the collections that `vuesho.config` creates when it runs, by their folder, type and patterns: create it there, with options that are the same in the build and on the server, like a `dir` from the root of the project rather than one read from an environment variable or `import.meta.dirname`.',
      ),
    );
  },
);
