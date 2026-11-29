import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test, vi } from "vitest";
import {
  buildPage,
  compilePage,
  MarkdownError,
  type MarkdownOptions,
  type PageCase,
} from "@vuesho/testing/pages";
import { autoTypeTablePlugin, createGenerator } from "../src";
import { typeTableToMarkdown } from "../src/auto-type-table/markdown";

// `<auto-type-table>` of a page renders `TypeTable` of the components module, with a slot of each field that isn't
// text, and gives the page's Markdown and search the table.

const fixtures = path.join(import.meta.dirname, "fixtures");
/** A file of the fixtures from the working folder, as a message names it. */
const fromCwd = (file: string) => path.relative(process.cwd(), path.join(fixtures, file));
const pages = path.join(fixtures, "pages");
// `TypeTable` of the UI, and one that renders the props and the slots it receives.
const components = path.join(fixtures, "components.ts");
const standIn = path.join(fixtures, "stand-in.ts");
const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-auto-type-table-")));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const generator = createGenerator({ tsconfigPath: path.join(fixtures, "tsconfig.json") });
const { markdownItPlugins } = await autoTypeTablePlugin({ generator }).markdown!();
const options: MarkdownOptions = { markdownItPlugins };

/** A page of the fixtures, or of `dir`, with the stand-in of `TypeTable`. */
const page = (source: string, dir = pages, ui = standIn): PageCase => ({
  source,
  dir,
  components: ui,
  options,
  highlightedCode: true,
  // The URL the server gives the file a description links to.
  links: { "sizes.md": "/sizes" },
});

/** The HTML, the Markdown and the search data of a page, as the server renders it. */
async function render(source: string, ui?: string) {
  const result = await buildPage(page(source, pages, ui));
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  return result.pages[0]!;
}

/** the problems of a page, as `code@file:line: message` */
async function problems(source: string, dir?: string): Promise<string[]> {
  try {
    await compilePage(page(source, dir));
    return [];
  } catch (error) {
    if (!(error instanceof MarkdownError)) throw error;
    return error.diagnostics.map(
      (item) => `${item.code}@${path.basename(item.file)}:${item.line}: ${item.message}`,
    );
  }
}

/** The slots of the tables of a page, in order. */
const slotsOf = (html: string) =>
  [...html.matchAll(/data-slot="([^"]+)"/g)].map(([, slot]) => slot);

test("the table of `fumadocs-typescript`'s fixture, its Markdown and its search records", async () => {
  const { html, markdown, structuredData } = await render(
    '<auto-type-table path="../test-2.ts" name="Player" />\n',
  );
  // the fields that aren't text are slots, and the others are props of the table
  expect(slotsOf(html)).toEqual([
    "name.type",
    "name.typeDescription",
    "name.default",
    "name.description",
    "age.type",
    "age.typeDescription",
  ]);
  expect(html).toMatch(
    /^<div data-c="TypeTable" id="type-table-test-2.ts-Player" type="\{&quot;name&quot;:\{&quot;type&quot;:&quot;string&quot;,&quot;required&quot;:true\},&quot;age&quot;:\{&quot;type&quot;:&quot;timestamp&quot;,&quot;required&quot;:true\}\}">/,
  );
  // those of `fumadocs-typescript` for the same file
  expect(markdown).toBe(
    [
      "### Player",
      "",
      "Player in the room",
      "",
      "| Prop   | Type     | Description                         |",
      "| ------ | -------- | ----------------------------------- |",
      "| `name` | `string` | The name of player Default: `Henry` |",
      "| `age`  | `number` |                                     |",
      "",
    ].join("\n"),
  );
  expect((structuredData as { contents: unknown }).contents).toEqual([
    {
      content:
        "| `name` | `string` | The name of player Default: `Henry` |\n| ------ | -------- | ----------------------------------- |",
      heading: "type-table-test-2.ts-Player-name",
      table: "type-table-test-2.ts-Player",
    },
    {
      content: "| `age` | `timestamp` |     |\n| ----- | ----------- | --- |",
      heading: "type-table-test-2.ts-Player-age",
      table: "type-table-test-2.ts-Player",
    },
  ]);
});

test("the Markdown of a page is that of `typeTableToMarkdown()` in place of the element, to its closing tag", async () => {
  const { markdown } = await render(
    '# Page\n\nBefore.\n\n<auto-type-table path="./props.ts" name="ButtonProps" />\n\n<auto-type-table path="./props.ts" name="ButtonProps">\n</auto-type-table>\n\nAfter.\n',
  );
  const [doc] = generator.generateTypeTable({
    path: path.join(pages, "props.ts"),
    name: "ButtonProps",
  });
  const table = typeTableToMarkdown(doc!);
  expect(markdown).toBe(`# Page [#page]\n\nBefore.\n\n${table}\n\n${table}\n\nAfter.\n`);
});

test("a slot of each field: types highlighted by the page's highlighter, descriptions as Markdown", async () => {
  const { html } = await render('<auto-type-table path="./props.ts" name="ButtonProps" />\n');
  // the link resolved as a link of the page, `{@link Size}` as its text, and `Array<string>` as text
  expect(html).toContain(
    '<span data-slot="size.description"><p>The size, see <a href="/sizes">sizes</a> and Size.</p><pre class="shiki',
  );
  expect(html).toContain(
    '<span data-slot="onClick.description"><p>Called on click, with <code>Array&lt;string&gt;</code> as text.</p>',
  );
  expect(html).toContain('<span data-slot="onClick.returns"><p>whether to stop</p>');
  expect(html).toContain(
    '<span data-slot="onClick.parameters.event"><p>the event of the <strong>click</strong></p>',
  );
  expect(html).toContain("&quot;deprecated&quot;:true");
});

test("the server renders the DOM of Fumadocs' table, with the types in their slots", async () => {
  const { html } = await render(
    '<auto-type-table path="./props.ts" name="ButtonProps" />\n',
    components,
  );
  expect(html).toContain(
    '<div id="type-table-props.ts-ButtonProps" class="@container flex flex-col',
  );
  expect(html).toContain(
    '<span class="@max-xl:hidden"><span class="shiki"><code class="shiki"><span style="--shiki-dark:#f97583;--shiki-light:#d73a49">function</span></code></span></span>',
  );
  // an entry whose name is no slot name has its type as text
  expect(html).toContain(
    '<code class="text-fd-primary min-w-fit w-1/4 font-mono font-medium pe-2">aria label</code><span class="@max-xl:hidden">string</span>',
  );
});

test("the props of a component, the default export of a `.vue` file", async () => {
  const { html, markdown } = await render('<auto-type-table path="../vue/Button.vue" />\n');
  expect(html).toContain('<div data-c="TypeTable" id="type-table-Button.vue-default"');
  expect(markdown).toContain("### Button\n\n| Prop        | Type");
});

test("the files a table read are dependencies of its page, outside `node_modules`", async () => {
  const dependencies = async (source: string) =>
    [...(await compilePage(page(source))).dependencies.keys()]
      .map((file) => path.relative(fixtures, file))
      .sort();
  const table = '<auto-type-table path="../test.ts" name="Test3" />\n';
  expect(await dependencies(table)).toEqual(["test-2.ts", "test.ts"]);
  // a component, whose props have a type of another file
  expect(await dependencies('<auto-type-table path="../vue/Button.vue" />\n')).toEqual([
    "vue/Button.vue",
    "vue/types.ts",
  ]);
});

test("a table from the cache keeps the files it read", async () => {
  const map = new Map<string, unknown>();
  const cache = {
    read: (key: string) => map.get(key),
    write: vi.fn((key: string, value: unknown) => void map.set(key, value)),
  };
  const cached = createGenerator({ tsconfigPath: path.join(fixtures, "tsconfig.json"), cache });
  // a compiler for each run, so the second reads the table from the cache
  const dependencies = async () => {
    const plugin = await autoTypeTablePlugin({ generator: cached }).markdown!();
    const out = await compilePage({
      ...page('<auto-type-table path="../test.ts" name="Test3" />\n'),
      options: plugin,
    });
    return [...out.dependencies.keys()].map((file) => path.relative(fixtures, file)).sort();
  };
  expect(await dependencies()).toEqual(["test-2.ts", "test.ts"]);
  expect(await dependencies()).toEqual(["test-2.ts", "test.ts"]);
  // The second run read the table from the cache.
  expect(cache.write).toHaveBeenCalledOnce();
});

test("a path of an included file is relative to that file, and `cwd` to the working directory", async () => {
  const { html, markdown } = await render(
    [
      "<include>./included.md</include>",
      "",
      `<auto-type-table cwd path="${path.relative(process.cwd(), path.join(pages, "props.ts"))}" name="Own" type="{ size: Size }" />`,
      "",
    ].join("\n"),
  );
  expect(html).toContain('id="type-table-props.ts-Sized"');
  expect(markdown).toContain("### Sized");
  expect(html).toContain('id="type-table-props.ts-Own"');
});

test("a `type` of several lines, after the file of `path`, on the lines of its tag", async () => {
  const { html } = await render(
    [
      "<auto-type-table",
      '  path="./props.ts"',
      "  type=\"import type { VNode } from 'vue';",
      "export type Sized = Pick<ButtonProps, 'size'> & { icon: VNode };\"",
      '  name="Sized"',
      "/>",
      "",
    ].join("\n"),
  );
  expect(html).toContain('<div data-c="TypeTable" id="type-table-props.ts-Sized"');
  expect(html).toContain('data-slot="icon.type"');
});

test("an element on its own line, closed or in another element, and attributes that pass to `TypeTable`", async () => {
  const { html } = await render(
    [
      '<auto-type-table type="{ a: 1 }" id="mine" class="wide"></auto-type-table>',
      "",
      '<div><AutoTypeTable type="{ b: 2 }" :data-x="1 + 1" /></div>',
      "",
    ].join("\n"),
  );
  expect(html).toContain('<div data-c="TypeTable" id="mine" class="wide" type=');
  expect(html).toMatch(/<div data-c="TypeTable" id="type-table-[0-9a-f]{8}" data-x="2" type=/);
});

test("each type written without a name has an id of its text, and its Markdown has no heading", async () => {
  const source = '<auto-type-table type="{ a: 1 }" />\n\n<auto-type-table type="{ b: 2 }" />\n';
  const { html, markdown } = await render(source);
  const ids = [...html.matchAll(/id="(type-table-[^"]+)"/g)].map(([, id]) => id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
  // The id stays the same in the next build.
  expect(
    [...(await render(source)).html.matchAll(/id="(type-table-[^"]+)"/g)].map(([, id]) => id),
  ).toEqual(ids);
  expect(markdown).not.toContain("###");
  expect(markdown).not.toContain("$Fumadocs");
});

describe("problems", () => {
  test("a bound attribute of the build, no file or type, a name of no export, a file that isn't there", async () => {
    expect(
      await problems(
        [
          '<auto-type-table :path="file" name="A" />',
          "",
          '<auto-type-table type="{ a: 1 }" :id="id" />',
          "",
          '<auto-type-table name="A" />',
          "",
          '<auto-type-table path="./props.ts" name="Nope" />',
          "",
          '<auto-type-table path="./missing.ts" name="A" />',
          "",
          '<auto-type-table path="./props.ts" />',
          "",
          '<auto-type-table type="type A = 1;',
          'type B = 2;" />',
          "",
          `<auto-type-table type='NonNullable<Missing["a"]>' />`,
          "",
        ].join("\n"),
      ),
    ).toEqual([
      "E-AUTO-TYPE-TABLE-ATTRIBUTE@page.md:1: `:path` of `<auto-type-table>` is bound: write `path` as text, since the build reads it before the page runs.",
      "E-AUTO-TYPE-TABLE-ATTRIBUTE@page.md:3: `:id` of `<auto-type-table>` is bound: write `id` as text, since the search records of the table link to it when the page compiles.",
      "E-AUTO-TYPE-TABLE@page.md:5: `<auto-type-table>` has neither `path` nor `type`: give it the file or the type of its table.",
      // A file is named from the working folder, the root of the site.
      `E-AUTO-TYPE-TABLE@page.md:7: \`<auto-type-table>\` fails: \`Nope\` is no export of \`${fromCwd("pages/props.ts")}\`.`,
      `E-AUTO-TYPE-TABLE@page.md:9: \`<auto-type-table>\` fails: \`${fromCwd("pages/missing.ts")}\` doesn't exist.`,
      "E-AUTO-TYPE-TABLE@page.md:11: `<auto-type-table>` has no table: name the export of `./props.ts` with `name`.",
      "E-AUTO-TYPE-TABLE@page.md:13: `<auto-type-table>` has no table: name the export of `type` with `name`.",
      // A type that doesn't resolve would give a table with no rows.
      `E-AUTO-TYPE-TABLE@page.md:16: \`<auto-type-table>\` fails: \`type\` doesn't type-check: Cannot find name 'Missing'. Write a type that TypeScript accepts at the end of a file in the working directory, from where its imports resolve.`,
    ]);
  });

  test("a problem in an included file is at its line there", async () => {
    writeFileSync(path.join(tmp, "bad.md"), 'Text.\n\n<auto-type-table name="A" />\n');
    expect(await problems("<include>./bad.md</include>\n", tmp)).toEqual([
      "E-AUTO-TYPE-TABLE@bad.md:3: `<auto-type-table>` has neither `path` nor `type`: give it the file or the type of its table.",
    ]);
  });
});
