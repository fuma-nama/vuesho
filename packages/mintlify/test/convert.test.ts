import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { convertMdx, convertPages } from "../src/convert";

test("imports go to `<script setup>`, exports to `<script>`, and a snippet becomes an include whose attributes give its props", () => {
  const { markdown, issues, snippets } = convertMdx(`---
title: Intro
---

import Install, { command } from "/snippets/install.mdx";
import Note from "./note.mdx";
import { ref } from "vue";
export const version = "1.0";

<Install />

<Note word="bananas" count={2} />
`);
  expect(issues).toEqual([]);
  expect(markdown).toBe(`---
title: Intro
---

<include cwd>snippets/install.md</include>

<include word="bananas" :count="2">./note.md</include>

<script>
export const version = "1.0";
</script>

<script setup>
import { command } from "/snippets/install.md";
import { ref } from "vue";
</script>
`);
  expect(snippets).toEqual([
    { file: "/snippets/install.md", props: [] },
    { file: "./note.md", props: ["word", "count"] },
  ]);
});

test("a snippet inside a paragraph, with content, or given `lang` or a spread is reported", () => {
  const { issues } = convertMdx(`import Note from "./note.mdx";

Text <Note /> here.

<Note>Content</Note>

<Note lang="ts" {...props} />
`);
  expect(issues.map(({ line }) => line)).toEqual([3, 5, 7, 7]);
});

test("expressions, props, spreads and comments take the syntax of Vue's templates", () => {
  const { markdown } = convertMdx(
    `# Version {version}

<CardGroup cols={2} {...props} className="cards" defaultOpen>
  <Card title="Start" href="/start" style={{ color: "red" }}>Read {/* later */} this.</Card>
</CardGroup>

<>Fragment</>
`,
  );
  expect(markdown).toBe(`# Version {{ version }}

<CardGroup :cols="2" v-bind="props" class="cards" defaultOpen>
  <Card title="Start" href="/start" :style="{ color: &quot;red&quot; }">Read <!-- later --> this.</Card>
</CardGroup>

<template>Fragment</template>
`);
});

test("JSX in an expression or a prop, and a React component, are left as they are and reported at their line", () => {
  const { markdown, issues } = convertMdx(`import Chart from "/snippets/chart.jsx";

{items.map((item) => <li>{item}</li>)}

<Card icon={<Icon />} />
`);
  expect(markdown).toContain("{items.map((item) => <li>{item}</li>)}");
  expect(markdown).toContain("<Card icon={<Icon />} />");
  expect(issues).toEqual([
    { line: 1, message: expect.stringContaining("`/snippets/chart.jsx` is a React component") },
    { line: 3, message: expect.stringContaining("holds JSX") },
    { line: 5, message: expect.stringContaining("`icon` of `<Card>` is JSX") },
  ]);
});

test("a page that isn't valid MDX gives no Markdown, and its error at its line", () => {
  const { markdown, issues } = convertMdx("---\ntitle: A\n---\n\n<Card\n");
  expect(markdown).toBeUndefined();
  expect(issues[0]?.message).toContain("It isn't valid MDX");
});

test("the command converts the MDX pages of folders, and reports what it leaves", async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-convert-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, "content/guide"), { recursive: true });
  mkdirSync(path.join(root, "snippets"));
  writeFileSync(
    path.join(root, "content/guide/intro.mdx"),
    'import Note from "/snippets/note.mdx";\n\n# Intro {name}\n\n<Note word="a" />\n',
  );
  writeFileSync(path.join(root, "snippets/note.mdx"), "Hi {word}.\n");
  writeFileSync(path.join(root, "content/broken.mdx"), "<Card\n");
  const logs: string[] = [];
  const result = await convertPages(
    ["content", "snippets", "missing"].map((dir) => path.join(root, dir)),
    (message) => logs.push(message),
    root,
  );
  expect(result).toEqual({ converted: 2, failed: 1 });
  expect(readFileSync(path.join(root, "content/guide/intro.md"), "utf8")).toBe(
    '# Intro {{ name }}\n\n<include cwd word="a">snippets/note.md</include>\n',
  );
  expect(readFileSync(path.join(root, "snippets/note.md"), "utf8")).toBe(
    'Hi {{ word }}.\n\n<script setup>\ndefineProps(["word"]);\n</script>\n',
  );
  expect(existsSync(path.join(root, "content/guide/intro.mdx"))).toBe(false);
  expect(existsSync(path.join(root, "content/broken.mdx"))).toBe(true);
  expect(logs).toEqual([expect.stringMatching(/broken\.mdx:\d+: It isn't valid MDX/)]);
});
