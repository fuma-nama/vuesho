import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import {
  buildPage,
  compilePage,
  fumadocs,
  MarkdownError,
  type MarkdownOptions,
} from "@vuesho/testing/pages";
import { ts2jsPlugin, type Ts2jsPluginOptions } from "../../src/markdown/ts2js";

const fixtures = path.join(import.meta.dirname, "../fixtures");
const dir = mkdtempSync(path.join(tmpdir(), "vuesho-ts2js-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const syntaxes = new Map<string, Promise<MarkdownOptions>>();
function syntaxOf(options: Ts2jsPluginOptions = {}) {
  const key = JSON.stringify(options);
  if (!syntaxes.has(key)) {
    syntaxes.set(
      key,
      (async () => {
        const { markdownItPlugins = [] } = await ts2jsPlugin(options).markdown!();
        return { markdownItPlugins: [...markdownItPlugins, ...fumadocs.markdownItPlugins!] };
      })(),
    );
  }
  return syntaxes.get(key)!;
}

async function render(source: string, options?: Ts2jsPluginOptions) {
  const result = await buildPage({
    source,
    dir: fixtures,
    options: await syntaxOf(options),
    highlightedCode: true,
  });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  const { html, markdown } = result.pages[0]!;
  const blocks = [...html.matchAll(/<pre[^>]*>[\s\S]*?<\/pre>/g)].map(([pre]) => pre);
  const code = blocks.map((pre) =>
    pre
      .replace(/^<pre[^>]*><code>|<\/code><\/pre>$/g, "")
      .split("\n")
      .map((line) =>
        line
          .replace(/<[^>]+>/g, "")
          .replace(/&#x3C;|&lt;/g, "<")
          .replace(/&#x26;/g, "&"),
      ),
  );
  return { html, markdown, blocks, code };
}

const block = (meta: string, code: string, lang = "ts") =>
  `\`\`\`${lang} ${meta}\n${code}\n\`\`\`\n`;

test("the tabs, in the order and the group of the options, with the meta of the block", async () => {
  const { html, blocks, code } = await render(
    block(
      'ts2js title="add.ts"',
      [
        'import type { A } from "./a";',
        "",
        "// adds two numbers",
        "export const add = (a: number, b: A): number => a + b; // [!code highlight]",
      ].join("\n"),
    ),
  );
  expect(html).toMatch(
    /^<div data-c="CodeBlockTabs" defaultvalue="TypeScript"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TypeScript">TypeScript<\/div><div data-c="CodeBlockTabsTrigger" value="JavaScript">JavaScript<\/div>/,
  );
  expect(blocks.map((pre) => / title="([^"]*)"/.exec(pre)?.[1])).toEqual(["add.ts", "add.ts"]);
  expect(code[1]).toEqual(["// adds two numbers", "export const add = (a, b) => a + b; "]);
  expect(blocks[1]!.split("\n").map((line) => /<span class="([^"]*)"/.exec(line)?.[1])).toEqual([
    "line",
    "line highlighted",
  ]);
});

test("the title of both blocks keeps its spaces", async () => {
  const { blocks } = await render(block('ts2js title="a  b.ts"', "const a: number = 1;"));
  expect(blocks.map((pre) => / title="([^"]*)"/.exec(pre)?.[1])).toEqual(["a  b.ts", "a  b.ts"]);
});

test('`ts2js="…"` is the meta of the JavaScript, and `defaultValue` and `tabGroup` order and group the tabs', async () => {
  const { html } = await render(
    block('ts2js=\'title="add.js"\' title="add.ts"', "const a: number = 1;"),
    { defaultValue: "js", tabGroup: "lang" },
  );
  expect(html).toMatch(
    /^<div data-c="CodeBlockTabs" defaultvalue="JavaScript" groupid="lang" persist>/,
  );
  expect(html.indexOf('title="add.js"')).toBeLessThan(html.indexOf('title="add.ts"'));
});

test("each block is a group of tabs of its own, next to another block or to a block with a `tab`", async () => {
  const { html } = await render(
    [
      block("ts2js", "const a: number = 1;"),
      block("ts2js", "const b: number = 2;"),
      block('tab="Other"', "const c = 3;", "js"),
    ].join("\n"),
  );
  expect(html.match(/<div data-c="CodeBlockTabs"[ >]/g)).toHaveLength(3);
  expect(html.match(/<div data-c="CodeBlockTabsTrigger" value="TypeScript">/g)).toHaveLength(2);
  expect(html).toContain('<div data-c="CodeBlockTabsTrigger" value="Other">');
});

test("`disableTrigger` converts every block of TypeScript, and a block of another language stays", async () => {
  const tabs = 'data-c="CodeBlockTabs"';
  expect(
    (await render(block("", "const a: number = 1;"), { disableTrigger: true })).html,
  ).toContain(tabs);
  expect((await render(block("", "const a: number = 1;"))).html).not.toContain(tabs);
  expect((await render(block("ts2js", "const a = 1;", "js"))).html).not.toContain(tabs);
});

test("tsx keeps the source as written: its indent, its blank lines and its comments", async () => {
  const { code } = await render(
    block(
      "ts2js",
      [
        'import type { ReactNode } from "react";',
        'import { type Props, render } from "./render";',
        "",
        "// a component",
        "function f(c: Props, children: ReactNode) {",
        "    if (c) {",
        "",
        "        return <div>{children as string}</div>;",
        "    }",
        "}",
      ].join("\n"),
      "tsx",
    ),
  );
  expect(code[1]).toMatchInlineSnapshot(`
    [
      "import { render } from "./render";",
      "",
      "// a component",
      "function f(c, children) {",
      "    if (c) {",
      "",
      "        return <div>{children}</div>;",
      "    }",
      "}",
    ]
  `);
});

test("an enum, which has no JavaScript without its types, fails a block marked `ts2js`, and leaves one that only `disableTrigger` converts", async () => {
  const source = block("", "const a = 1;\nenum Color {\n  Red,\n}");
  const { html, code } = await render(source, { disableTrigger: true });
  expect(html).not.toContain('data-c="CodeBlockTabs"');
  expect(code).toEqual([["const a = 1;", "enum Color {", "  Red,", "}"]]);

  const error = await compilePage({
    source: `# Page\n\n${block("ts2js", "const a = 1;\nenum Color {\n  Red,\n}")}`,
    dir,
    options: await syntaxOf({ disableTrigger: true }),
  }).catch((caught: unknown) => caught);
  expect((error as MarkdownError).diagnostics.map((item) => item.message)).toMatchInlineSnapshot(`
    [
      "The code block can't be converted to JavaScript, at its line 2: Cannot strip an enum, which has runtime semantics",
    ]
  `);
});

test("a source indented with two spaces", async () => {
  const { code } = await render(
    block("ts2js", "function g(a: number) {\n  if (a) {\n    return a;\n  }\n}"),
  );
  expect(code[1]).toEqual(["function g(a) {", "  if (a) {", "    return a;", "  }", "}"]);
});

test("the Markdown of the page keeps the block as written", async () => {
  const source = block("ts2js", "const a: number = 1;");
  expect((await render(source)).markdown).toBe(source);
});

test("a block of an included file, and a syntax error at its line", async () => {
  writeFileSync(path.join(dir, "included.md"), `Text.\n\n${block("ts2js", "const a: = 1;")}`);
  const error = await compilePage({
    source: `# Page\n\n${block("ts2js", "const b = (;")}\n<include>./included.md</include>\n`,
    dir,
    options: await syntaxOf(),
  }).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(MarkdownError);
  expect(
    (error as MarkdownError).diagnostics.map(
      (item) => `${path.basename(item.file)}:${item.line}: ${item.message} (${item.code})`,
    ),
  ).toMatchInlineSnapshot(`
    [
      "page.md:3: The code block can't be converted to JavaScript, at its line 1: Unexpected token (E-TS2JS)",
      "included.md:3: The code block can't be converted to JavaScript, at its line 1: Unexpected token (E-TS2JS)",
    ]
  `);
});
