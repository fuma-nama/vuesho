import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ayuLight from "@pierre/highlights/themes/ayu-light";
import dracula from "@pierre/highlights/themes/dracula";
import { remarkHeading, structure } from "fumadocs-core/mdx-plugins";
import { fromMarkdown } from "mdast-util-from-markdown";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { mdxjs } from "micromark-extension-mdxjs";
import type { ShikiTransformer } from "@shikijs/types";
import markdownIt, { type MarkdownIt, type StateCore, type Token } from "markdown-it";
import { createHighlighter } from "shiki";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import type { DevEnvironment } from "vite";
import { createNodeImportMeta, ESModulesEvaluator, ModuleRunner } from "vite/module-runner";
import { createSSRApp, toDisplayString } from "vue";
import { renderToString } from "vue/server-renderer";
import { appStateKey } from "../../src/app/composables";
import { headingIdsKey } from "../../src/app/composables";
import { createCompiler, MarkdownError, type MarkdownOptions } from "../../src/markdown/compile";
import {
  blockId,
  diagnose,
  admonitionsPlugin,
  filesPlugin,
  mermaidPlugin,
  importBinding,
  numberInToc,
  pageMarkdownSyntax,
  getStructuredData,
  extractStructuredData,
  readTagAttributes,
  buildToc,
  createVueElement,
  type MarkdownEnv,
} from "../../src/markdown/index";
import { compileComponent } from "../../src/markdown/vite/component";
import { npm } from "../../src/markdown/code-tabs";
import {
  buildPage,
  compilePage,
  componentsModule,
  fumadocs,
  imageSizeReads,
  importPage,
  renderPageOutputs,
  type PageCase,
  type PageModule,
} from "@vuesho/testing/pages";
import { inlineMath } from "./inline-math";
import { blockIds, parseMarkdown } from "./remark";
import { createShikiHighlighter } from "../../src/highlight/shiki";
import { md, type MarkdownValue } from "../../src/markdown/md-tag";
import {
  renderPageForm,
  type MarkdownContext,
  type PageModule as CompiledPage,
} from "../../src/markdown/outputs-server";
import { createStart, getRuntime } from "../../src/site/context";
import { createSite } from "../../src/site/site";
import type { TOCEntry } from "../../src/site/types";
import { hasMarkdownForm, stripMarkdownForm } from "../../src/markdown/vite/markdown-form";
import { parseFileScripts } from "../../src/vite/macro";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { markdownPlugin } from "../../src/markdown/site";

// A page as the build compiles it: what a site sees of it, its HTML and its outputs for each value of its props, and its
// module: the data the server reads, like the keys of its links, and the files the page depends on in development.

const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));
// Each test writes the files its pages read into a folder of its own.
let out: string;
beforeEach(() => {
  out = mkdtempSync(path.join(tmpdir(), "vuesho-compile-"));
  return () => rmSync(out, { recursive: true, force: true });
});

/** What the build's compiler gives for a page of the fixtures, or of the folder of `filePath`. */
const compile = (
  source: string,
  options?: MarkdownOptions,
  filePath = path.join(fixtures, "page.md"),
  params?: string[],
) => compilePage({ source, options, dir: path.dirname(filePath), params });

async function problems(
  source: string,
  params?: string[],
  options?: MarkdownOptions,
): Promise<string[]> {
  try {
    await compile(source, options, undefined, params);
    return [];
  } catch (error) {
    if (!(error instanceof MarkdownError)) throw error;
    return error.diagnostics.map((item) => `${item.code}@${item.line}:${item.column}`);
  }
}

let count = 0;

/** The exports of the module of a page, whose data the server reads, like the keys of its links. */
const dataOf = async (out: Awaited<ReturnType<typeof compile>>) =>
  (await importPage(out, out.file)) as CompiledPage & Record<string, unknown>;

/** An output of the module of a compiled page for `props`, as the server renders it. */
function outputOf(
  mod: CompiledPage,
  target: "toc",
  props?: Record<string, unknown>,
): Promise<TOCEntry[]>;
function outputOf(
  mod: CompiledPage,
  target: "markdown",
  props?: Record<string, unknown>,
): Promise<string>;
function outputOf(
  mod: CompiledPage,
  target: "search",
  props?: Record<string, unknown>,
): Promise<unknown>;
async function outputOf(
  mod: CompiledPage,
  target: "toc" | "search" | "markdown",
  props = {},
): Promise<unknown> {
  const outputs = await renderPageOutputs(mod as never, props);
  return target === "toc"
    ? outputs.toc
    : target === "search"
      ? outputs.structuredData
      : outputs.markdown;
}

/** What a site sees of a page as the build compiles it, for each value of its props: its HTML and its outputs. */
async function renderAll(page: PageCase) {
  const result = await buildPage({ highlightedCode: true, ...page });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  return result.pages;
}

/**
 * What a site sees of a page of the fixtures, or of the folder of `filePath`, rendered for `props` with the texts of
 * the UI of `translations`.
 */
async function render(
  source: string,
  options?: MarkdownOptions,
  translations?: Record<string, string>,
  {
    params,
    props,
    filePath = path.join(fixtures, "page.md"),
  }: {
    params?: string[];
    props?: Record<string, unknown>;
    filePath?: string;
  } = {},
) {
  const [shown] = await renderAll({
    source,
    options,
    translations,
    params,
    props: props && [props],
    dir: path.dirname(filePath),
  });
  return shown!;
}

describe("syntax", () => {
  test("CommonMark and GFM, with the elements of Markdown as the components of the module", async () => {
    const { html } = await render(
      [
        "Some **bold**, _em_, ~~gone~~ and `code`, see [a link](/x) or https://example.com",
        "",
        "| a | b |",
        "| - | :-: |",
        "| 1 | 2 |",
        "",
        "- [ ] to do",
        "- [x] done",
        "",
        "Text[^1].",
        "",
        "[^1]: A note.",
      ].join("\n"),
    );
    expect(html).toContain(
      "<strong>bold</strong>, <em>em</em>, <del>gone</del> and <code>code</code>",
    );
    expect(html).toContain('<a data-c="a" href="/x">a link</a>');
    expect(html).toContain('<a data-c="a" href="https://example.com">https://example.com</a>');
    expect(html).toContain('<th align="center">b</th>');
    expect(html).toContain(
      '<li class="task-list-item"><input type="checkbox" disabled> to do</li>',
    );
    expect(html).toContain('href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref');
    expect(html).toContain(
      '<section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2>',
    );
  });

  test("an element has Markdown children, indented freely, and Vue's directives and shorthands as written", async () => {
    const { html } =
      await render(`<Callout type="warn" :title="'Careful'" @click.stop="go" v-if="true">
    Do **not** do this.

    - one
    - two
</Callout>

<Tabs :items="['a', 'b']" v-bind="{ id: 'tabs' }">
  <Tab value="a">Tab **a**</Tab>
  <template #footer>The **end**</template>
</Tabs>

<script setup>
const go = () => {};
</script>
`);
    // The directives apply, and a slot's template has Markdown too.
    expect(html).toContain(
      '<aside data-c="Callout" type="warn" title="Careful"><p>Do <strong>not</strong> do this.</p><ul><li>one</li><li>two</li></ul></aside>',
    );
    expect(html).toContain(
      '<div data-c="Tabs" items="[&quot;a&quot;,&quot;b&quot;]" id="tabs"><span data-slot="footer">The <strong>end</strong></span><div data-c="Tab" value="a">Tab <strong>a</strong></div> </div>',
    );
  });

  test("the blocks of the page are its blocks: `<script setup>`, `<script>` and `<style scoped>`", async () => {
    const { html } = await render(`<script setup lang="ts">
import { ref } from "vue";
const count = ref<number>(1);
</script>

<script lang="ts">
export const extra: number = 2;
</script>

Count: {{ count }}, {{ extra }}.

<style scoped>
p { color: red; }
</style>
`);
    // The value of the script renders in the scope of the style.
    expect(html).toMatch(/<p data-v-\w+>Count: 1, 2.<\/p>/);
  });

  test("the title of a code block keeps its spaces", async () => {
    const { html } = await render('```ts title="a  b.ts"\nconst a = 1;\n```\n');
    expect(html).toContain('title="a  b.ts"');
  });

  test("the syntax of Fumadocs: heading ids and tags, code titles and tabs, notations, `npm`", async () => {
    const { html, toc } = await render(
      `## Install [#setup]

## Only here [!toc]

## Only in the table [toc]

\`\`\`ts title="a.ts"
const a = 1; // [!code highlight]
\`\`\`

\`\`\`ts tab="TS"
const b = 1;
\`\`\`

\`\`\`js tab="JS"
const b = 1;
\`\`\`

\`\`\`npm
npm i vuesho
\`\`\`
`,
      fumadocs,
    );
    expect(toc).toEqual([
      { title: "Install", depth: 2, url: "#setup" },
      { title: "Only in the table", depth: 2, url: "#only-in-the-table-toc" },
    ]);
    expect(html).toContain('<h2 id="setup">Install</h2>');
    expect(html).toContain("Only here</h2>");
    expect(html).not.toContain("Only in the table</h2>");
    expect(html).toContain('title="a.ts"');
    expect(html).toContain('<span class="line highlighted">');
    expect(html).not.toContain("[!code highlight]");
    expect(html).toContain('<div data-c="CodeBlockTabsTrigger" value="TS">TS</div>');
    expect(html).toContain('<div data-c="CodeBlockTabsTrigger" value="pnpm">pnpm</div>');
  });

  test("the code themes of the options, as variables the color mode switches", async () => {
    const own = await render("```ts\nconst a = 1;\n```", {
      highlight: { themes: { light: ayuLight, dark: dracula } },
    });
    expect(own.html).toContain("shiki-themes ayu-light dracula-theme");
    expect(own.html).toContain("--shiki-dark:#ff79c6;--shiki-light:#fa8d3e");
    expect((await render("```ts\nconst a = 1;\n```")).html).toContain(
      "shiki-themes github-light github-dark",
    );
  });

  test("`<include>` embeds a file, or a section of it, and the page depends on it", async () => {
    const { html } = await render("<include>./include.md#second</include>");
    expect(html).toContain("The second section.");
    expect(html).not.toContain("The first section.");
    const { dependencies } = await compile("<include>./include.md</include>");
    expect([...dependencies.keys()]).toEqual([path.join(fixtures, "include.md")]);
  });

  test("the specifier of an include is read as the page writes it, without emphasis", async () => {
    const dir = path.join(out, "specifier");
    mkdirSync(path.join(dir, "_x_"), { recursive: true });
    writeFileSync(path.join(dir, "_x_/*y*.md"), "The part.\n");
    const page = path.join(dir, "page.md");
    for (const source of [
      "<include>./_x_/*y*.md</include>",
      "<include>\n./_x_/*y*.md\n</include>",
    ]) {
      const { dependencies } = await compile(source, undefined, page);
      expect([...dependencies.keys()], source).toEqual([path.join(dir, "_x_/*y*.md")]);
    }
  });

  test("the section of an include is by the ids the file gives its headings, which reserve a custom id", async () => {
    const second = await render("<include>./include-ids.md#setup-1</include>");
    expect(second.html).toContain("Setting up.");
    expect(second.html).not.toContain("Installing.");
    const first = await render("<include>./include-ids.md#setup</include>");
    expect(first.html).toContain("Installing.");
    expect(first.html).not.toContain("Setting up.");
  });

  test("a plugin of markdown-it adds syntax, which renders as its HTML", async () => {
    const mark = (md: any) => {
      md.inline.ruler.before("emphasis", "mark", (state: any, silent: boolean) => {
        if (!state.src.startsWith("==", state.pos)) return false;
        const end = state.src.indexOf("==", state.pos + 2);
        if (end < 0) return false;
        if (!silent) state.push("mark", "", 0).content = state.src.slice(state.pos + 2, end);
        state.pos = end + 2;
        return true;
      });
      md.renderer.rules.mark = (tokens: any[], i: number) => `<mark>${tokens[i].content}</mark>`;
    };
    const { html } = await render("A ==marked== word.", { markdownItPlugins: [mark] });
    expect(html).toBe("<p>A <mark>marked</mark> word.</p>");
  });

  test("a title in the table of contents has the text of a token that a plugin adds, like an emoji", async () => {
    const shortcodes = (md: any) => {
      md.inline.ruler.push("shortcode", (state: any, silent: boolean) => {
        if (!state.src.startsWith(":tada:", state.pos)) return false;
        if (!silent)
          Object.assign(state.push("shortcode", "", 0), { markup: "tada", content: "🎉" });
        state.pos += ":tada:".length;
        return true;
      });
      md.renderer.rules.shortcode = (tokens: any[], i: number) => tokens[i].content;
    };
    const { html, toc } = await render("## Release :tada:\n\n## **New** :tada: <b>bold</b>\n", {
      markdownItPlugins: [shortcodes],
    });
    expect(html).toBe(
      '<h2 id="release-">Release 🎉</h2><h2 id="new--bold"><strong>New</strong> 🎉 <b>bold</b></h2>',
    );
    // The text of a tag of HTML stays out, while the text between tags stays in.
    expect(toc).toEqual([
      { title: "Release 🎉", depth: 2, url: "#release-" },
      { title: [{ type: "strong", children: ["New"] }, " 🎉 bold"], depth: 2, url: "#new--bold" },
    ]);
  });

  test("a tag of a heading stays in its id, unless a rule before the include removes it, as in Fumadocs", async () => {
    /** A rule that removes ` [tag]` from the end of headings, keeping a custom id after it. */
    const removes = (tag: string) => (state: StateCore) => {
      for (const [i, token] of state.tokens.entries()) {
        const text = token.type === "heading_open" && state.tokens[i + 1]!.children?.at(-1);
        if (text) text.content = text.content.replace(` [${tag}]`, "");
      }
    };
    const tags = (md: MarkdownIt) => {
      md.core.ruler.after("inline", "new_tags", removes("new"));
      md.core.ruler.push("beta_tags", removes("beta"));
    };
    writeFileSync(
      path.join(out, "tags.md"),
      "## Install [new]\n\nInstalling.\n\n## Run [beta]\n\nRunning.\n",
    );
    const { html, toc, markdown } = await render(
      "## Deploy [new]\n\n## Build [beta]\n\n## Test [beta] [#test]\n\n<include>./tags.md#install</include>\n\n<include>./tags.md#run-beta</include>\n",
      { markdownItPlugins: [tags] },
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(html).toBe(
      '<h2 id="deploy">Deploy</h2><h2 id="build-beta">Build</h2><h2 id="test">Test</h2><h2 id="install">Install</h2><p>Installing.</p><h2 id="run-beta">Run</h2><p>Running.</p>',
    );
    expect((toc as TOCEntry[]).map((item) => item.url)).toEqual([
      "#deploy",
      "#build-beta",
      "#test",
      "#install",
      "#run-beta",
    ]);
    // The Markdown has the title that renders, without the tags the rules remove.
    expect(markdown).toContain("## Deploy [#deploy]");
    expect(markdown).toContain("## Build [#build-beta]");
  });

  test("a plugin numbers headings in the table of contents among those of a list that render", async () => {
    // Each heading that ends with `[figure]` is numbered among the figures of the page.
    const figures = (md: MarkdownIt) => {
      md.core.ruler.after("inline", "figures", (state: StateCore) => {
        for (const [i, token] of state.tokens.entries()) {
          const text = token.type === "heading_open" && state.tokens[i + 1]!.children?.at(-1);
          if (!text || !text.content.includes(" [figure]")) continue;
          text.content = text.content.replace(" [figure]", "");
          numberInToc(token, "figure", "figures");
        }
      });
    };
    const options = { markdownItPlugins: [figures] };
    const { toc } = await render(
      "## One [figure]\n\n## Two [figure] [!toc]\n\n## Three [figure]\n",
      options,
    );
    expect(toc).toEqual([
      { title: "One", depth: 2, url: "#one", figure: 1 },
      { title: "Three", depth: 2, url: "#three", figure: 3 },
    ]);
    const [wide, narrow] = await renderAll({
      source:
        '## One [figure]\n\n<template v-if="wide">\n\n## Wide [figure]\n\n</template>\n\n## Last [figure]\n',
      options,
      dir: fixtures,
      params: ["wide"],
      props: [{ wide: true }, { wide: false }],
    });
    const numbers = (page: typeof wide) =>
      (page!.toc as { title: string; figure: number }[]).map((item) => [item.title, item.figure]);
    expect(numbers(wide)).toEqual([
      ["One", 1],
      ["Wide", 2],
      ["Last", 3],
    ]);
    expect(numbers(narrow)).toEqual([
      ["One", 1],
      ["Last", 2],
    ]);
  });

  test("an element that the components don't replace, like `p`, is a component that a rule of markdown-it writes, as in VitePress", async () => {
    const paragraphs = (md: MarkdownIt) =>
      md.core.ruler.push("callouts", (state) => {
        for (const token of state.tokens) if (token.tag === "p") token.tag = "Callout";
      });
    const { html } = await render("Text.\n\n- Item.\n", { markdownItPlugins: [paragraphs] });
    expect(html).toBe('<aside data-c="Callout">Text.</aside><ul><li>Item.</li></ul>');
  });

  test("a component a rule of a plugin writes comes from the components of the pages, or is an error at its line", async () => {
    // The plugin turns `::: badge text` into a `<Badge>` block, and `::: missing` into `<Missing>`.
    const blocks = (md: any) => {
      md.block.ruler.before(
        "paragraph",
        "badge",
        (state: any, start: number, _: number, silent: boolean) => {
          const line = state.src.slice(
            state.bMarks[start] + state.tShift[start],
            state.eMarks[start],
          );
          const match = /^::: (badge|missing) (.*)$/.exec(line);
          if (!match) return false;
          if (silent) return true;
          const token = state.push("badge", "", 0);
          Object.assign(token, { info: match[1], content: match[2], map: [start, start + 1] });
          state.line = start + 1;
          return true;
        },
      );
      md.renderer.rules.badge = (tokens: any[], i: number) => {
        const name = tokens[i].info === "badge" ? "Badge" : "Missing";
        return `<${name} class="x">${tokens[i].content}</${name}>\n`;
      };
    };
    const options = { markdownItPlugins: [blocks] };
    // `Badge` of the components of the pages renders it.
    const { html } = await render("Text.\n\n::: badge new\n", options);
    expect(html).toBe('<p>Text.</p><span data-c="Badge" class="x">new</span>');
    expect(await problems("# Title\n\nText.\n\n::: missing old\n", undefined, options)).toEqual([
      "E-UNKNOWN-COMPONENT@5:1",
    ]);
  });

  test("a plugin emits elements with `createVueElement`, which the Markdown of the page leaves out, and an include", async () => {
    // A core rule puts each quote in a `<Card>`, and a block rule makes `@include file` an include.
    const plugin = (md: MarkdownIt) => {
      md.core.ruler.push("cards", (state) => {
        const tokens = state.tokens;
        for (let i = tokens.length - 1; i >= 0; i--) {
          if (tokens[i]!.type !== "blockquote_open") continue;
          let end = i;
          while (
            tokens[end]!.type !== "blockquote_close" ||
            tokens[end]!.level !== tokens[i]!.level
          )
            end++;
          tokens.splice(end + 1, 0, createVueElement(state, "Card", {}, -1, tokens[i]!));
          tokens.splice(i, 0, createVueElement(state, "Card", { title: "Quote" }, 1, tokens[i]!));
        }
      });
      md.block.ruler.before("paragraph", "at_include", (state, start, _, silent) => {
        const line = state.src.slice(
          state.bMarks[start]! + state.tShift[start]!,
          state.eMarks[start],
        );
        const match = /^@include (\S+)$/.exec(line);
        if (!match) return false;
        if (silent) return true;
        createVueElement(state, "include", {}, 1);
        const inline = state.push("inline", "", 0);
        Object.assign(inline, { content: match[1], map: [start, start + 1], children: [] });
        createVueElement(state, "include", {}, -1);
        state.line = start + 1;
        return true;
      });
    };
    const { html, markdown } = await render("> Quoted.\n\n@include ./include.md#second\n", {
      markdownItPlugins: [plugin],
    });
    expect(html).toBe(
      '<div data-c="Card" title="Quote"><blockquote><p>Quoted.</p></blockquote></div><h2 id="second">Second</h2><p>The second section.</p>',
    );
    expect(markdown).toBe("> Quoted.\n\n## Second [#second]\n\nThe second section.\n");
  });

  test("a plugin gives an element an export of a module with `importBinding`, read from the file of its token", async () => {
    // A rule after the include renders each `<demo src export label />` with the export of `src`.
    const plugin = (md: MarkdownIt) => {
      md.core.ruler.push("demos", (state) => {
        state.tokens = state.tokens.flatMap((token) => {
          if (token.type !== "vue_tag" || token.info !== "demo") return [token];
          const own = Object.fromEntries(
            readTagAttributes(token)!.map(({ name, value }) => [name, value ?? ""]),
          );
          const local = importBinding(state, token, own.src!, own.export);
          const attributes = { ":is": local, ...(own.label && { label: own.label }) };
          return [
            createVueElement(state, "component", attributes, 1, token),
            createVueElement(state, "component", {}, -1, token),
          ];
        });
      });
    };
    writeFileSync(
      path.join(out, "demo.ts"),
      [
        'import { defineComponent, h } from "vue";',
        'export default defineComponent({ props: { label: String }, setup: (props) => () => h("span", props.label) });',
        'export const Named = defineComponent({ setup: () => () => h("b", "named") });',
      ].join("\n"),
    );
    mkdirSync(path.join(out, "parts"));
    writeFileSync(path.join(out, "parts/inner.md"), '<demo src="../demo.ts" label="inner" />\n');
    const { html } = await render(
      '<demo src="./demo.ts" label="page" />\n\n<demo src="./demo.ts" export="Named" />\n\n<include>./parts/inner.md</include>\n',
      { markdownItPlugins: [plugin] },
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    // The page and the file it includes name the same export.
    expect(html).toBe("<span>page</span><b>named</b><span>inner</span>");
  });

  test("a plugin reads the attributes of a tag on a line of its own, among tags and in text, with their values decoded", async () => {
    const read: unknown[] = [];
    const plugin = (md: MarkdownIt) => {
      md.core.ruler.push("read_attributes", (state) => {
        for (const token of state.tokens.flatMap((token) => [token, ...(token.children ?? [])])) {
          if (
            /^(vue_open|vue_tag|html_inline)$/.test(token.type) &&
            !token.content.startsWith("</")
          )
            read.push([token.type, readTagAttributes(token)]);
        }
        // An element the plugin writes has the attributes it was given.
        read.push([
          "generated",
          readTagAttributes(createVueElement(state, "Card", { title: "a &amp; b" }, 1)),
        ]);
      });
    };
    await compile(
      '<Card src="intro.mp4" title="Tom &amp; Jerry" :autoplay="false" muted>\n\n<div><Badge v-if=\'a > 1\' /></div>\n\nA <Badge title=x /> b.\n\n</Card>\n',
      { markdownItPlugins: [plugin] },
      undefined,
      ["a"],
    );
    expect(read).toEqual([
      [
        "vue_open",
        [
          { name: "src", value: "intro.mp4" },
          { name: "title", value: "Tom & Jerry" },
          { name: ":autoplay", value: "false" },
          { name: "muted", value: null },
        ],
      ],
      ["vue_open", []],
      ["vue_tag", [{ name: "v-if", value: "a > 1" }]],
      ["html_inline", [{ name: "title", value: "x" }]],
      ["generated", [{ name: "title", value: "a &amp; b" }]],
    ]);
  });

  test("an attribute keeps its value, character references included, in a tag and in an element a plugin writes", async () => {
    // The rule writes a `<Card>` with the value that `readTagAttributes()` gives for the `<Badge>` before it.
    const plugin = (md: MarkdownIt) => {
      md.core.ruler.push("copy_title", (state) => {
        const at = state.tokens.findIndex((token) => token.type === "vue_tag");
        const title = readTagAttributes(state.tokens[at]!)!.find(({ name }) => name === "title")!;
        state.tokens.splice(
          at + 1,
          0,
          createVueElement(state, "Card", { title: title.value }, 1, state.tokens[at]!),
          createVueElement(state, "Card", {}, -1, state.tokens[at]!),
        );
      });
    };
    const { html } = await render(
      '<div><Badge title="&amp;lt; Tom &amp; Jerry &quot;" /></div>\n\n![&amp;lt; a &amp; b](./a.png)\n',
      { markdownItPlugins: [plugin], imageSize: false },
    );
    expect(html).toContain('<span data-c="Badge" title="&amp;lt; Tom &amp; Jerry &quot;"></span>');
    expect(html).toContain('<div data-c="Card" title="&amp;lt; Tom &amp; Jerry &quot;"></div>');
    expect(html).toContain('alt="&amp;lt; a &amp; b"');
  });

  test("a tag on several lines of a quote is the tag without the markers of the quote", async () => {
    const { html } = await render('> <Card :title="[\n>   1, 2 ].join()" />\n');
    expect(html).toContain('<blockquote><div data-c="Card" title="1,2"></div></blockquote>');
  });

  test("a component imported in `<script>` is in the template", async () => {
    const { html } = await render(
      `<Numbered />\n\n<script>\nimport { Steps as Numbered } from "@vuesho/testing/page-components";\n</script>\n`,
    );
    expect(html).toBe('<ol data-c="Steps"></ol>');
  });

  test("footnotes: a note referenced twice, and an inline note beside a label", async () => {
    const { html } = await render(
      "One[^a] two[^a] three^[an inline note] four[^1].\n\n[^a]: Note A.\n[^1]: Note one.\n",
    );
    expect(html).toContain('id="user-content-fnref-a"');
    expect(html).toContain('id="user-content-fnref-a-2"');
    expect(html).toContain('<li id="user-content-fn-inline%202">');
    expect(html).toContain('<li id="user-content-fn-1">');
    expect(html).toContain("an inline note");
    expect(html).toContain('aria-label="Back to reference 1-2"');
  });

  test("footnotes: those of the files a page includes are in its one list, numbered by their first references", async () => {
    writeFileSync(path.join(out, "notes.md"), "Middle[^y] and again[^x].\n\n[^y]: Why.\n");
    const { html } = await render(
      "Start[^x].\n\n<include>./notes.md</include>\n\nEnd[^z].\n\n[^x]: Ex.\n[^z]: Zed.\n",
      undefined,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(html.match(/data-footnotes/g)).toHaveLength(1);
    const numbers = [...html.matchAll(/data-footnote-ref[^>]*>(\d+)</g)].map((match) => match[1]);
    expect(numbers).toEqual(["1", "2", "1", "3"]);
    const notes = [...html.matchAll(/<li id="user-content-fn-(\w+)">/g)].map((match) => match[1]);
    expect(notes).toEqual(["x", "y", "z"]);
    expect(html).toContain('id="user-content-fnref-x-2"');
    const twice = await render(
      "<include>./notes.md</include>\n\n<include>./notes.md</include>\n\n[^x]: Ex.\n",
      undefined,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(twice.html.match(/<li id="user-content-fn-y">/g)).toHaveLength(1);
    const { markdown } = await render(
      "Start[^x].\n\n<include>./notes.md</include>\n\n[^x]: Ex.\n",
      undefined,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    // The Markdown numbers the notes as the page does, in its one list.
    expect(markdown).toBe("Start[^1].\n\nMiddle[^2] and again[^1].\n\n[^1]: Ex.\n\n[^2]: Why.\n");
  });

  test("footnotes: the heading and the labels of the links back are texts of the UI in the language of the document", async () => {
    const { html } = await render("One[^a].\n\n[^a]: Note.\n", undefined, {
      "Footnotes(footnotes)": "脚注",
      "Back to reference {reference}(footnotes)(aria-label)":
        "参照 {reference} に戻る (\\{reference})",
    });
    expect(html).toContain('<h2 class="sr-only" id="footnote-label">脚注</h2>');
    expect(html).toContain('aria-label="参照 1 に戻る ({reference})"');
  });

  test("images: a file next to the page is imported, a path of the site gets the base path, both with their size", async () => {
    vi.stubEnv("BASE_URL", "/docs/");
    onTestFinished(() => void vi.unstubAllEnvs());
    const { html } = await render(
      '![Next](./image.png)\n\n![Wide](/wide.png "A title")\n\n![Logo](/logo.svg)\n\n![Space](</my image.svg>)\n\n<Card src="/data.json" />\n\n<Card src="data.json" />\n',
    );
    // The URL of the file is the one the bundler serves.
    expect(html).toMatch(/<img alt="Next" src="[^"]*\/image\.png" width="3" height="2">/);
    expect(html).toContain(
      '<img alt="Wide" src="/docs/wide.png" title="A title" width="8" height="4">',
    );
    // An SVG whose size can't be read gets no size, as in Fumadocs. This one doesn't exist.
    expect(html).toContain('<img alt="Logo" src="/docs/logo.svg">');
    expect(html).toContain('<div data-c="Card" src="/docs/data.json"></div>');
    // markdown-it percent-encodes the path, and the base path goes before it unchanged.
    expect(html).toContain('<img alt="Space" src="/docs/my%20image.svg">');
    // A relative `src` of a component stays as written. Vue imports the ones of `img`, `video` and `source` itself.
    expect(html).toContain('<div data-c="Card" src="data.json"></div>');
  });

  test("images: the attributes that a plugin of markdown-it gives an image are kept, escaped", async () => {
    const attributes = (md: MarkdownIt) =>
      md.core.ruler.push("attributes", (state) => {
        for (const token of state.tokens.flatMap((own) => own.children ?? [])) {
          if (token.type !== "image") continue;
          token.attrSet("class", "rounded");
          token.attrSet("data-note", 'a "b"');
          token.attrSet("width", '1" onerror="x');
          token.attrSet("height", "2");
        }
      });
    const { html } = await render("![Logo](/logo.svg)\n", { markdownItPlugins: [attributes] });
    expect(html).toContain('class="rounded" data-note="a &quot;b&quot;"');
    expect(html).toContain('width="1&quot; onerror=&quot;x" height="2"');
  });

  test("images: the Markdown of a page has a path of the site with the base path, also as its only value", async () => {
    vi.stubEnv("BASE_URL", "/docs/");
    onTestFinished(() => void vi.unstubAllEnvs());
    const { markdown } = await render("![Logo](/logo.svg)\n");
    expect(markdown).toBe("![Logo](/docs/logo.svg)\n");
  });

  /** A server of images, whose `/a.png` is an image of 3 by 2 pixels, and whose other paths answer 404. */
  async function imageServer() {
    const png = readFileSync(path.join(fixtures, "image.png"));
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(request.url!);
      if (request.url === "/a.png") response.end(png);
      else response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => void server.close());
    return { origin: `http://127.0.0.1:${(server.address() as { port: number }).port}`, requests };
  }

  test("images: the build reads the size of an external image once per URL, and the page receives it when it renders", async () => {
    const { origin, requests } = await imageServer();
    const options: MarkdownOptions = { imageSize: { external: { timeout: 5000 } } };
    const url = `${origin}/a.png`;
    // The compile lists the images, whose sizes the server's module of the page holds, with where each is.
    const image = (await compile(`![A](${url})\n`, options)).remoteImages[0]!;
    expect(image).toMatchObject({ url, onError: "error", timeout: 5000, line: 1, column: 1 });
    // The compile started the read, which the server's transform of the page waits for.
    const imageSizes = await imageSizeReads.readAll([image]);
    expect(imageSizes).toEqual({ [url]: [3, 2] });
    // The page renders with the size the server sends.
    const page = { source: `![A](${url})\n`, dir: fixtures, imageSizes };
    expect((await renderAll({ ...page, options }))[0]!.html).toBe(
      `<p><img src="${url}" alt="A" width="3" height="2"></p>`,
    );
    await compile(`Again ![A](${url})\n`, options);
    expect(requests).toEqual(["/a.png"]);
    const off = { imageSize: { external: false } } satisfies MarkdownOptions;
    expect((await compile(`![A](${url})\n`, off)).remoteImages).toEqual([]);
    expect((await renderAll({ ...page, options: off }))[0]!.html).toBe(
      `<p><img src="${url}" alt="A"></p>`,
    );
    expect(requests).toHaveLength(1);
  });

  test("images: an external image whose size can't be read fails the page, or `onError` says what it does", async () => {
    const { origin } = await imageServer();
    const missing = `${origin}/b.png`;
    const page = `# Title\n\n![B](${missing})\n`;
    const image = (await compile(page)).remoteImages[0]!;
    expect(image).toMatchObject({ url: missing, onError: "error", line: 3, column: 1 });
    // The error names the file and the line of the image.
    await expect(imageSizeReads.readAll([image])).rejects.toThrow(
      new RegExp(
        `${image.file}:3:1: The size of the image \`${missing}\` can't be read: .*\\(E-IMAGE-SIZE\\)$`,
      ),
    );
    // A hidden image leaves the page, and an ignored one renders without a size.
    const hidden = await imageSizeReads.readAll([{ ...image, onError: "hide" }]);
    expect(hidden).toEqual({ [missing]: null });
    const [shown] = await renderAll({
      source: page,
      dir: fixtures,
      options: { imageSize: { onError: "hide" } },
      imageSizes: hidden,
    });
    expect(shown!.html).toBe('<h1 id="title">Title</h1><p></p>');
    const ignored = { imageSize: { onError: "ignore" } } satisfies MarkdownOptions;
    expect((await compile(page, ignored)).remoteImages).toMatchObject([
      { url: missing, onError: "ignore" },
    ]);
    expect(await imageSizeReads.readAll([{ ...image, onError: "ignore" }])).toEqual({});
    const errors: Error[] = [];
    const own = await compile(page, { imageSize: { onError: (error) => void errors.push(error) } });
    expect(own.remoteImages).toMatchObject([{ url: missing, onError: "ignore" }]);
    await vi.waitFor(() => expect(errors).toHaveLength(1));
  });

  test("images: `imagePlaceholder` gives each image file of a page a blurred placeholder", async () => {
    const page =
      "![Next](./image.png)\n\n![Wide](/wide.png)\n\n![Far](https://example.com/far.png)\n";
    const options: MarkdownOptions = { imageSize: { external: false }, imagePlaceholder: "blur" };
    const { html } = await render(page, options);
    expect(html).toMatch(
      /<img alt="Next" src="[^"]*" width="3" height="2" placeholder="data:image\/svg\+xml;charset=utf-8,%3Csvg [^"]*">/,
    );
    expect(html).toMatch(
      /<img alt="Wide" [^>]* width="8" height="4" placeholder="data:image\/svg\+xml/,
    );
    expect(html).toContain('<img src="https://example.com/far.png" alt="Far">');
  });

  test("images: `imageSize: false` reads no size", async () => {
    const { html } = await render("![Next](./image.png)\n\n![Missing](./missing.png)\n", {
      imageSize: false,
    });
    expect(html).toMatch(/^<p><img alt="Next" src="[^"]*\/image\.png"><\/p>/);
  });

  test("links to files: the server resolves them by keys, the paths of the files, from the folder they are written in", async () => {
    const source = [
      "[Guide](./guide.md#start) and [same](./guide.md) and [away](https://example.com) and [up](/x)",
      "",
      '<a href="../readme.md">Read</a>',
      "",
      "<include>./shared/linked.md</include>",
      "",
    ].join("\n");
    // The keys are paths from the root, here the folder of the page, so the same `href` in another folder is another
    // key.
    expect((await dataOf(await compile(source))).links).toEqual([
      "guide.md#start",
      "guide.md",
      "../readme.md",
      "shared/guide.md#start",
    ]);
    const [shown] = await renderAll({
      source,
      dir: fixtures,
      links: {
        "guide.md#start": "/guide#start",
        "guide.md": "/guide",
        "../readme.md": "/readme",
        "shared/guide.md#start": "/shared/guide#start",
      },
    });
    expect(shown!.html).toBe(
      '<p><a data-c="a" href="/guide#start">Guide</a> and <a data-c="a" href="/guide">same</a> and <a data-c="a" href="https://example.com">away</a> and <a data-c="a" href="/x">up</a></p><a href="/readme">Read</a><p>See <a data-c="a" href="/shared/guide#start">the guide</a>.</p>',
    );
    // Without URLs from the server, a link stays as written.
    expect((await render(source)).html).toContain(
      '<a data-c="a" href="./guide.md#start">Guide</a>',
    );
  });

  test("an `<a>` with a path of the site gets the base path, while other links stay as written", async () => {
    vi.stubEnv("BASE_URL", "/docs/");
    onTestFinished(() => void vi.unstubAllEnvs());
    const { html } = await render(
      '<a href="/about#team">About</a> <a href="#top">Top</a> <a href="mailto:a@b.c">Mail</a> <a href="https://x.dev">X</a> <a href="guide">Guide</a> [Up](/x)\n',
    );
    // The base path is left out of the link of Markdown, since the component `a` adds it itself.
    expect(html).toBe(
      '<p><a href="/docs/about#team">About</a> <a href="#top">Top</a> <a href="mailto:a@b.c">Mail</a> <a href="https://x.dev">X</a> <a href="guide">Guide</a> <a data-c="a" href="/x">Up</a></p>',
    );
  });

  test("links to files: the links and the external images of a Markdown file the page includes are the page's too", async () => {
    const { origin } = await imageServer();
    const root = await writeProject({
      "content/index.md":
        "---\ntitle: Home\n---\n\n[Guide](./guide.md)\n\n<include>../src/part.md</include>\n",
      "content/guide.md": "---\ntitle: Guide\n---\n",
      "src/part.md": `[Again](../content/guide.md)\n\n![A](${origin}/a.png)\n`,
    });
    const response = await fetch(await listenDev(await startDev(root)));
    const html = (await response.text()).replace(/<!--[\s\S]*?-->/g, "");
    expect(html).toContain('<a href="/guide">Again</a>');
    expect(html).toMatch(/<img [^>]*alt="A" width="3" height="2"/);
  });

  test("a page without content renders", async () => {
    const { html } = await render("---\ntitle: Empty\n---\n");
    expect(html).toBe("");
  });

  test("a problem of an inline element is at its column, in a quote, and in a cell at its row", async () => {
    expect(await problems("> a <b>\n> c </i>\n")).toEqual([
      "E-ELEMENT-UNCLOSED@1:5",
      "E-CLOSE-UNMATCHED@2:5",
    ]);
    expect(await problems("| a |\n| - |\n| `<b>` \\| <b>x |\n")).toEqual([
      "E-ELEMENT-UNCLOSED@3:1",
    ]);
  });

  test("elements nested deeper than the stack, left open, are errors", async () => {
    const found = await problems(`${"<div>".repeat(3000)}\n`);
    expect(found).toHaveLength(3000);
    expect(found[0]).toBe("E-ELEMENT-UNCLOSED@1:1");
  });

  test.each([
    ["paragraphs", "\n\n"],
    ["one paragraph", "\n"],
  ])(
    "the compile of a page is linear in its length, with an element and a value on each line, in %s",
    async (_, between) => {
      // As the test of a long line of tags: four times the lines take about four times as long when the compile is
      // linear, and sixteen times when it is quadratic.
      const sources = [2_000, 8_000].map((count) =>
        `<b>a</b> {{ framework }}${between}`.repeat(count),
      );
      const fastest = sources.map(() => Infinity);
      await compile(sources[0]!, undefined, undefined, ["framework"]);
      for (let run = 0; run < 3; run++) {
        for (const [size, source] of sources.entries()) {
          const start = process.threadCpuUsage();
          await compile(source, undefined, undefined, ["framework"]);
          const { user, system } = process.threadCpuUsage(start);
          fastest[size] = Math.min(fastest[size]!, user + system);
        }
      }
      expect(fastest[1]! / fastest[0]!).toBeLessThan(8);
    },
  );

  test("a long line of tags that never close is linear", async () => {
    // The time of four times the tags is compared with the time of the tags, so the speed of the machine cancels out:
    // a linear scan takes about 4 times as long, and a quadratic one 16 times. Each run counts the CPU time of the
    // thread, which leaves out the waits of a busy machine for a core. After a run that warms the engine up, the runs of
    // the two sizes alternate, and each size keeps its fastest run, so a pause of the collector or code that the engine
    // hasn't optimized yet doesn't skew one size against the other.
    const sources = [10_000, 40_000].map((count) => `${"<a ".repeat(count)}\n`);
    const fastest = sources.map(() => Infinity);
    expect(await problems(sources[0]!)).toEqual([]);
    for (let run = 0; run < 5; run++) {
      for (const [size, source] of sources.entries()) {
        const start = process.threadCpuUsage();
        expect(await problems(source)).toEqual([]);
        const { user, system } = process.threadCpuUsage(start);
        fastest[size] = Math.min(fastest[size]!, user + system);
      }
    }
    expect(fastest[1]! / fastest[0]!).toBeLessThan(8);
  });
});

describe("coded errors at the line and column of the author", () => {
  test.each([
    ["E-ELEMENT-UNCLOSED", "Text.\n\n<Callout>\nText.\n", "3:1"],
    ["E-ELEMENT-UNCLOSED", "A <b>bold text.\n", "1:3"],
    ["E-ELEMENT-UNCLOSED", "*a <b>b* c</b>\n", "1:4"],
    ["E-CLOSE-UNMATCHED", "<Callout>\nText.\n</Tab>\n</Callout>\n", "3:1"],
    ["E-UNKNOWN-COMPONENT", "<Calout>\nText.\n</Calout>\n", "1:1"],
    // The content of an ATX heading starts after its `#`s, and markdown-it trims the last line of a setext heading.
    ["E-UNKNOWN-COMPONENT", "> ##  Title <Calout />\n", "1:13"],
    ["E-UNKNOWN-COMPONENT", "Title\n<Calout />  \n===\n", "2:1"],
  ])("%s", async (code, source, at) => {
    expect(await problems(source)).toContain(`${code}@${at}`);
  });

  test("a tag in an HTML comment is no component, as Vue's parser leaves the comment out", async () => {
    expect(
      await problems("<!-- <Chart /> -->\n\nText <!-- <Chart /> --> and\n<!--\n<Chart />\n-->\n"),
    ).toEqual([]);
  });

  test("each problem names its fix, those of the syntax together, then those of the components", async () => {
    const file = path.join(fixtures, "page.md");
    const syntax = await compile("<Callout>\nText.\n</Tab>\n</Callout>\n\n<Tabs>\n").catch(
      (error: Error) => error,
    );
    expect(syntax).toBeInstanceOf(MarkdownError);
    expect((syntax as Error).message).toBe(
      [
        `[Vuesho] ${file}:3:1: \`</Tab>\` closes nothing in this paragraph: remove it, or open the element before it. (E-CLOSE-UNMATCHED)`,
        `${file}:6:1: \`<Tabs>\` is not closed: close it with \`</Tabs>\` on a line of its own, at the end of its content. (E-ELEMENT-UNCLOSED)`,
      ].join("\n"),
    );
    const components = await compile("<Calout>\nText.\n</Calout>\n\n<Tabz />\n").catch(
      (error: Error) => error,
    );
    const fix = (name: string) =>
      `\`<${name}>\` is not a component of the pages or an import of the page: check its name, add it to src/components/content/, or import it in \`<script setup>\`. (E-UNKNOWN-COMPONENT)`;
    expect((components as Error).message).toBe(
      [`[Vuesho] ${file}:1:1: ${fix("Calout")}`, `${file}:5:1: ${fix("Tabz")}`].join("\n"),
    );
  });

  test("a file with CRLF line endings has the problems at its lines, and its Markdown has one kind of line ending", async () => {
    const source =
      "---\r\ntitle: Hi\r\n---\r\n\r\n# Title\r\n\r\n<Callout>\r\nText.\r\n</Callout>\r\n\r\n<Tabs>\r\n<Tab>\r\nx\r\n</Tabs>\r\n";
    expect(await problems(source)).toEqual(["E-ELEMENT-UNCLOSED@12:1"]);
    const { markdown } = await render(
      source.replace("<Tabs>\r\n<Tab>\r\nx\r\n</Tabs>", "Last <b>x</b>."),
    );
    expect(markdown).toBe("# Title [#title]\n\n<Callout>\nText.\n</Callout>\n\nLast <b>x</b>.\n");
  });

  test("a problem of an included file is at its line, in a file the page includes", async () => {
    const error = await compile("# Page\n\n<include>./part.md</include>\n").catch(
      (error: Error) => error,
    );
    expect(error).toBeInstanceOf(MarkdownError);
    expect((error as Error).message).toBe(
      `[Vuesho] ${path.join(fixtures, "part.md")}:3:1: \`<Callout>\` is not closed: close it with \`</Callout>\` on a line of its own, at the end of its content. (E-ELEMENT-UNCLOSED)`,
    );
  });

  test("an include is a component of its own at the included file, with the file's blocks, and its style a module at the file with the page in its query", async () => {
    const { component, styles, includes } = await compile("<include>./part-script.md</include>\n");
    expect(component.scripts).toContain(
      'import MdInclude0 from "./part-script.md?vuesho-include&page=page.md&index=0";',
    );
    expect(component.scripts).not.toContain("const x = 1;");
    expect(component.template).toBe("<MdInclude0 />\n");
    expect(styles).toEqual([]);
    expect(includes).toHaveLength(1);
    expect(includes[0]!.file).toBe(path.join(fixtures, "part-script.md"));
    expect(includes[0]!.component.scripts).toContain("const x = 1;");
    expect(includes[0]!.component.scripts).toContain(
      'import "./part-script.md?vuesho-style&index=0&page=page.md&lang.css";',
    );
    expect(includes[0]!.styles).toEqual(["\n.a { color: red; }\n"]);
  });

  test("a syntax error of a script is a problem at its line, and not a component the script imports", async () => {
    expect(
      await problems(
        '# Title\n\n<Foo />\n\n<script setup>\nimport Foo from "./Foo.vue";\nconst x = ;\n</script>\n',
      ),
    ).toEqual(["E-SCRIPT-SYNTAX@7:11"]);
  });

  test("Vue's components, the names of the page's scripts, and props it declares are no errors", async () => {
    expect(
      await problems(`<Transition><Counter /></Transition>

<BaseTransition><Counter /></BaseTransition>

{{ props.a }}

<script setup lang="ts">
import Counter from "./Counter.vue";
const props = defineProps<{ a: string }>();
</script>
`),
    ).toEqual([]);
  });

  test("a syntax a page doesn't have is Markdown and text, as CommonMark reads it", async () => {
    const { html } = await render(
      [
        ":::note",
        "A {/* note */} and {value}.",
        ":::",
        "",
        "> [!NOTE]",
        "> Quoted.",
        "",
        "## Install {#setup}",
        "",
        "    const indented = 1;",
        "",
      ].join("\n"),
    );
    expect(html).toContain("<p>:::note A {/* note */} and {value}. :::</p>");
    expect(html).toContain("<blockquote><p>[!NOTE] Quoted.</p></blockquote>");
    expect(html).toContain('<h2 id="install-setup">Install {#setup}</h2>');
    expect(html).toMatch(/<pre data-c="pre"[^>]*><code>.*const indented = 1;/);
  });
});

describe("the search data, against the remark line of Fumadocs", () => {
  // Each case expects the records that `remark-structure` of Fumadocs gives for the same Markdown.
  test.each([
    ["prose", '## Intro\n\nSome **bold** and `code`, a [link](/x "t") and ![image](/i.png).\n'],
    ["lists and quotes", "- one\n- two\n  1. nested\n\n> quoted *text*\n> on two lines\n"],
    ["tables", "| a | b \\| c |\n| - | - |\n| `x \\| y` | [l](/y) and [m](/z) |\n| *e* |  |\n"],
    // Search has the text that renders, where Fumadocs slices the source, so the source has no character reference.
    ["breaks and escapes", "line one\nline two\nthree \\*not em\\* & more\n"],
    ["headings", "# One\n\nText.\n\n### Three [#id]\n\nMore.\n"],
  ])("%s", async (_, source) => {
    expect((await render(source)).structuredData).toEqual(structure(source));
  });
});

describe("the ids of headings, against `remarkHeading` of Fumadocs", () => {
  /** The ids that `remarkHeading` of the installed `fumadocs-core` gives the headings of a tree of mdast. */
  function idsOf(tree: any): string[] {
    remarkHeading()(tree, { data: {} } as never, () => {});
    const ids: string[] = [];
    const walk = (node: any) => {
      if (node.type === "heading") ids.push(node.data.hProperties.id);
      for (const child of node.children ?? []) walk(child);
    };
    walk(tree);
    return ids;
  }
  const markdownIds = async (source: string) => idsOf(await parseMarkdown(source));
  /** Parses MDX as Fumadocs MDX does: its remark-mdx is micromark-extension-mdxjs with mdast-util-mdx. */
  function mdxIds(source: string): string[] {
    return idsOf(
      fromMarkdown(source, { extensions: [mdxjs()], mdastExtensions: [mdxFromMarkdown()] }),
    );
  }
  const idsOfToc = async (source: string, options?: MarkdownOptions) =>
    ((await render(source, options)).toc as TOCEntry[]).map((item) => item.url.slice(1));

  test("a heading has the text of a token that a plugin adds, like inline math, in its id, as `flattenNode` reads it", async () => {
    const options = { markdownItPlugins: [inlineMath] };
    const source = [
      "## Formula $E = mc^2$ holds",
      "## $x$ and $y$",
      "## Formula $E = mc^2$ holds",
      "### Plain `code` and **bold**",
      "",
    ].join("\n\n");
    const ids = await idsOfToc(source, options);
    expect(ids).toEqual(await markdownIds(source));
    expect(ids).toEqual([
      "formula-e--mc2-holds",
      "x-and-y",
      "formula-e--mc2-holds-1",
      "plain-code-and-bold",
    ]);
    // A heading whose id depends on the props of its page gets the same text when the page renders.
    const { html } = await render("## Use {{ framework }} $x$\n", options, undefined, {
      params: ["framework"],
      props: { framework: "vue" },
    });
    const [id] = await markdownIds("## Use vue $x$\n");
    expect(id).toBe("use-vue-x");
    expect(html).toContain(`<h2 id="${id}">`);
  });

  test("a heading keeps the whitespace around what has no text, like a component or an image, as Fumadocs MDX gives it", async () => {
    const source = "## Title <Note />\n\n## <Note /> Title\n\n## Title ![image](/a.png)\n";
    const ids = await idsOfToc(source, { imageSize: false });
    expect(ids).toEqual(mdxIds(source));
    expect(ids).toEqual(["title-", "-title", "title--1"]);
    // The same on a page whose ids depend on its props, here by a branch.
    const branched = await render(
      `${source}\n<template v-if="framework === 'a'">\n\n## Branch\n\n</template>\n`,
      { imageSize: false },
      undefined,
      { params: ["framework"], props: { framework: "a" } },
    );
    for (const id of ["title-", "-title", "title--1", "branch"]) {
      expect(branched.html).toContain(`id="${id}"`);
    }
    // When the page renders an id that depends on its props, it trims the text, as `createHeadingIds()` of Fumadocs
    // does with the parts of the heading, a value that renders nothing leaving the whitespace around it.
    const { createHeadingIds } = await import("fumadocs-core/mdx-plugins/remark-heading.runtime");
    const [id] = createHeadingIds((props, slug) => [
      slug(["Use ", (props as { framework: string }).framework, " "]),
    ])({ framework: "vue" });
    expect(id).toBe("use-vue");
    const { html } = await render("## Use {{ framework }} <Note />\n", undefined, undefined, {
      params: ["framework"],
      props: { framework: "vue" },
    });
    expect(html).toContain(`<h2 id="${id}">`);
  });
});

describe("the plugins of the pipeline", () => {
  test("mermaid: a `mermaid` code block is `<Mermaid chart>`, and the Markdown of the page keeps the code block", async () => {
    const options = await mermaidPlugin().markdown!();
    const source = "```mermaid\ngraph TD\n  A --> B\n```\n\n```js\nlet a;\n```\n";
    const { html, markdown } = await render(source, options);
    expect(html).toMatch(
      /^<div data-c="Mermaid" chart="graph TD\n {2}A --&gt; B"><\/div><pre data-c="pre"/,
    );
    expect(markdown).toBe(source);

    const quoted = await render("```mermaid\nA[\"{{ x }}\"] --> B['it']\n```\n", options);
    expect(quoted.html).toBe(
      '<div data-c="Mermaid" chart="A[&quot;{{ x }}&quot;] --&gt; B[&#39;it&#39;]"></div>',
    );
  });

  test("mermaid: the code blocks of an included file, and a page without `Mermaid` fails at the line of the code block", async () => {
    const options = await mermaidPlugin().markdown!();
    writeFileSync(path.join(out, "chart.md"), "Text.\n\n```mermaid\ngraph LR\n```\n");
    const { html } = await render("<include>./chart.md</include>\n", options, undefined, {
      filePath: path.join(out, "page.md"),
    });
    expect(html).toBe('<p>Text.</p><div data-c="Mermaid" chart="graph LR"></div>');

    // Components of the pages without `Mermaid`.
    writeFileSync(path.join(out, "components.ts"), "export const pre = {};\n");
    expect(
      await buildPage({
        source: "# Title\n\n```mermaid\ngraph LR\n```\n",
        dir: fixtures,
        components: path.join(out, "components.ts"),
        options,
      }),
    ).toEqual({ problems: ["E-UNKNOWN-COMPONENT@3:1"] });
  });

  test("admonitions: the containers of VitePress and Fumadocs, nested with a longer marker, and GitHub's alerts, are callouts with a Markdown title", async () => {
    const options = await admonitionsPlugin().markdown!();
    const { html } = await render(
      [
        ":::: tip Use `x`",
        "Some **text**.",
        "",
        ":::danger[Careful]",
        "Inner.",
        ":::",
        "::::",
        "",
        "::: details",
        "Hidden.",
        ":::",
        "",
        "> [!WARNING]",
        "> A warning.",
        "",
        "> A quote.",
        "",
        "> [!TIP]  ",
        "> After a hard break.",
        "",
        "> [!constructor]",
        "> Not a type.",
        "",
        "::: constructor",
        ":::",
        "",
        "::: code-group",
        ":::",
        "",
        "::: info",
        "Not closed.",
      ].join("\n"),
      options,
    );
    expect(html).toBe(
      [
        '<aside data-c="Callout" type="info"><span data-slot="title">Use <code>x</code></span><p>Some <strong>text</strong>.</p>',
        '<aside data-c="Callout" type="error"><span data-slot="title">Careful</span><p>Inner.</p></aside></aside>',
        "<details><summary>Details</summary><p>Hidden.</p></details>",
        '<aside data-c="Callout" type="warning"><p>A warning.</p></aside>',
        "<blockquote><p>A quote.</p></blockquote>",
        '<aside data-c="Callout" type="info"><p>After a hard break.</p></aside>',
        "<blockquote><p>[!constructor] Not a type.</p></blockquote>",
        "<p>::: constructor :::</p>",
        '<p>::: code-group :::</p><aside data-c="Callout" type="info"><p>Not closed.</p></aside>',
      ].join(""),
    );
  });

  test("a component of a token a rule adds without lines is at the part of the page before it", async () => {
    const plugin = (md: MarkdownIt) =>
      md.core.ruler.push("unknown", (state) => {
        const token = new state.Token("html_block", "", 0);
        token.content = "<Unknown />\n";
        state.tokens.push(token);
      });
    expect(
      await problems("# Title\n\nText.\n\n```js\nconst a = 1;\n```\n", undefined, {
        markdownItPlugins: [plugin],
      }),
    ).toEqual(["E-UNKNOWN-COMPONENT@5:1"]);
  });

  describe("files", () => {
    const tree = (html: string) =>
      html
        .replace(/<span data-c="File" name="([^"]+)"><\/span>/g, "$1;")
        .replace(/<div data-c="Folder" name="([^"]+)"( defaultopen)?>/g, (_, name, open) =>
          open ? `${name}+(` : `${name}(`,
        )
        .replace(/<div data-c="Files">/g, "[")
        .replace(/<\/div>/g, ")");

    test("a `files` code block is a tree with every folder open, and the Markdown of the page keeps it", async () => {
      const options = await filesPlugin().markdown!();
      const source =
        "```files\nproject\n├── src\n│   ├── index.js\n│   └── utils/\n├── package.json\n```\n\n```files\na.ts\nb/\n  c.ts\n```\n";
      const { html, markdown } = await render(source, options);
      expect(tree(html)).toBe("[project+(src+(index.js;utils/+())package.json;))[a.ts;b/+(c.ts;))");
      expect(markdown).toBe(source);
      expect((await render("```files\n\n```\n", options)).html).toMatch(/^<pre data-c="pre"/);
    });

    test("`<auto-files>` is the tree of the files its patterns find in its folder, which the page depends on", async () => {
      const options = await filesPlugin().markdown!();
      const dir = mkdtempSync(path.join(tmpdir(), "vuesho-auto-files-"));
      try {
        for (const file of [
          "scripts/a.ts",
          "scripts/lib/b.ts",
          "scripts/lib/c.js",
          "scripts/.d.ts",
        ]) {
          mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
          writeFileSync(path.join(dir, file), "");
        }
        const filePath = path.join(dir, "page.md");
        const { html, markdown } = await render(
          'Before.\n\n<auto-files dir="scripts" pattern="**/*.ts" />\n\n<div>\n<auto-files dir="./scripts" pattern="**/*" pattern="!lib/c.js" defaultOpenAll />\n</div>\n',
          options,
          undefined,
          { filePath },
        );
        expect(tree(html)).toBe(
          "<p>Before.</p>[scripts(a.ts;lib(b.ts;)))<div>[scripts+(a.ts;lib+(b.ts;))))",
        );
        expect(markdown).toBe(
          "Before.\n\n```\na.ts\nlib/b.ts\n```\n\n<div>\n```\na.ts\nlib/b.ts\n```\n</div>\n",
        );
        // The closing tag on a line of its own goes with the element.
        const closed = await render(
          '<auto-files dir="scripts" pattern="*.ts">\n</auto-files>\n\nAfter.\n',
          options,
          undefined,
          { filePath },
        );
        expect(closed.markdown).toBe("```\na.ts\n```\n\nAfter.\n");
        const compiled = await compile(
          '<auto-files dir="scripts" pattern="*" />\n',
          options,
          filePath,
        );
        expect([...compiled.dependencies.keys()]).toEqual([path.join(dir, "scripts")]);

        const problems = await compile(
          '<auto-files dir="scripts" />\n\n<auto-files :pattern="p" />\n\n<auto-files dir="none" pattern="*" />\n',
          options,
          filePath,
        ).then(
          () => [],
          (error: MarkdownError) =>
            error.diagnostics.map((item) => `${item.code}@${item.line}: ${item.message}`),
        );
        expect(problems).toEqual([
          'E-AUTO-FILES@1: `<auto-files>` has no `pattern`: give it the files to list, like `pattern="**/*.ts"`.',
          "E-AUTO-FILES@3: `:pattern` of `<auto-files>` is bound: write `pattern` as text, since the build reads it before the page runs.",
          'E-AUTO-FILES@5: `dir="none"` of `<auto-files>` names no folder: give a folder relative to the file.',
        ]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("blockId", () => {
    const options = { markdownItPlugins: [blockId], imageSize: false as const };
    const blocks = (html: string, value = "default") =>
      [...html.matchAll(new RegExp(`<(\\w+)[^>]*? id="([^"]+)" data-block="${value}"`, "g"))].map(
        (match) => `${match[1]}#${match[2]}`,
      );

    test("the ids of `remarkBlockId` of Fumadocs, and the Markdown, the table of contents and the search data unchanged", async () => {
      const source = readFileSync(path.join(fixtures, "block-ids.md"), "utf8");
      // Both read inline math, which gives a paragraph the text of a token of a plugin.
      const { html, ...outputs } = await render(source, {
        ...options,
        markdownItPlugins: [blockId, inlineMath],
      });
      expect(blocks(html)).toEqual(await blockIds());
      const { html: _, ...plain } = await render(source, {
        imageSize: false,
        markdownItPlugins: [inlineMath],
      });
      expect(outputs).toEqual(plain);
    });

    test("the content of an element the page writes gets none, and the content of a step one", async () => {
      const { html } = await render(
        [
          '<Callout title="Note">\n\nInside.\n\n</Callout>',
          '<template v-if="true">\n\nIn a branch.\n\n</template>',
          "<Badge>Only an element</Badge>",
          "Text with <Badge>an element</Badge>.",
          "## Install [step]",
          "Run it.",
          "",
        ].join("\n\n"),
        { markdownItPlugins: [[blockId, { generateId: ({ text }: { text: string }) => text }]] },
      );
      expect(blocks(html)).toEqual(["p#text-with-an-element", "p#run-it"]);
    });

    test("an id of its own stays, and `generateId`, `shouldGenerate` and `addDataAttribute`", async () => {
      const { html } = await render("# Title\n\nSame.\n\nSame.\n\n> A quote.\n", {
        markdownItPlugins: [
          [
            blockId,
            {
              generateId: ({ token, text }: { token: Token; text: string }) =>
                `${token.tag} ${text}`,
              shouldGenerate: (token: Token) =>
                token.type === "blockquote_open" ? "skip" : token.type === "paragraph_open",
              addDataAttribute: "feedback",
            },
          ],
        ],
      });
      expect(html).toBe(
        '<h1 id="title">Title</h1><p id="p-same" data-block="feedback">Same.</p><p id="p-same-1" data-block="feedback">Same.</p><blockquote><p>A quote.</p></blockquote>',
      );
      const none = await render("Text.\n", {
        markdownItPlugins: [[blockId, { addDataAttribute: null }]],
      });
      expect(none.html).toMatch(/^<p id="[\w-]+">Text\.<\/p>$/);
    });

    test("the blocks of an included file, in the ids of the page", async () => {
      writeFileSync(path.join(out, "blocks.md"), "Same.\n");
      const { html } = await render(
        "Same.\n\n<include>./blocks.md</include>\n",
        options,
        undefined,
        {
          filePath: path.join(out, "page.md"),
        },
      );
      const [first, second] = blocks(html);
      expect(second).toBe(`${first}-1`);
    });
  });

  test("steps: consecutive headings with `[step]`, each with its content, until a heading of another kind", async () => {
    const source = [
      "Before.",
      "## Install [step]",
      "Run it.",
      "### Detail",
      "## Configure [step] [#config]",
      "### Part one [step]",
      "### Part two [step]",
      "## After",
      "The end.",
      "",
    ].join("\n\n");
    const { html, toc, structuredData, markdown } = await render(source, fumadocs);
    expect(html).toBe(
      [
        "<p>Before.</p>",
        '<ol data-c="Steps">',
        '<div data-c="Step"><h2 id="install-step">Install</h2><p>Run it.</p><h3 id="detail">Detail</h3></div>',
        '<div data-c="Step"><h2 id="config">Configure</h2><ol data-c="Steps">',
        '<div data-c="Step"><h3 id="part-one-step">Part one</h3></div>',
        '<div data-c="Step"><h3 id="part-two-step">Part two</h3></div>',
        "</ol></div></ol>",
        '<h2 id="after">After</h2><p>The end.</p>',
      ].join(""),
    );
    const items = toc as { title: string; _step?: number }[];
    expect(items.map((item) => [item.title, item._step])).toEqual([
      ["Install", 1],
      ["Detail", undefined],
      ["Configure", 2],
      ["Part one", 1],
      ["Part two", 2],
      ["After", undefined],
    ]);
    expect(items[1]).not.toHaveProperty("_step");
    const data = structuredData as { headings: { id: string; content: string }[] };
    expect(data.headings.slice(0, 2)).toEqual([
      { id: "install-step", content: "Install" },
      { id: "detail", content: "Detail" },
    ]);
    // The id keeps the tag of the step, as Fumadocs slugs a heading before `remarkSteps`, and the Markdown has the title
    // that renders.
    expect(markdown).toContain("## Install [#install-step]");
  });

  test("steps: the steps of a page and of a file it includes are one list, numbered across both", async () => {
    writeFileSync(path.join(out, "more.md"), "## Two [step]\n\nB.\n");
    const { html, toc } = await render(
      "## One [step]\n\nA.\n\n<include>./more.md</include>\n",
      fumadocs,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(html.match(/data-c="Steps"/g)).toHaveLength(1);
    expect(html.match(/data-c="Step"/g)).toHaveLength(2);
    const items = toc as { title: string; _step?: number }[];
    expect(items.map((item) => [item.title, item._step])).toEqual([
      ["One", 1],
      ["Two", 2],
    ]);
  });

  test("steps: the footnotes of a page that ends with a step are not in the step", async () => {
    const { html } = await render("## One [step]\n\nA note[^1].\n\n[^1]: The note.\n", fumadocs);
    expect(html).toMatch(/<\/ol><section data-footnotes/);
  });

  test("steps: a list inside an element, and a heading without the tag is no step", async () => {
    const { html } = await render(
      "<Callout>\n\n## One [step]\n\nA.\n\n## Two [step]\n\n</Callout>\n\n## Not a step\n",
      fumadocs,
    );
    expect(html).toBe(
      '<aside data-c="Callout"><ol data-c="Steps"><div data-c="Step"><h2 id="one-step">One</h2><p>A.</p></div><div data-c="Step"><h2 id="two-step">Two</h2></div></ol></aside><h2 id="not-a-step">Not a step</h2>',
    );
  });

  test("headings: ids from the slugger of GitHub, unique on a page, and the table of contents", async () => {
    const { html, toc } = await render(
      "## Install `vuesho`\n\n## Install `vuesho`\n\n### Use {{ x }} [#use]\n\n<script setup>\nconst x = 1;\n</script>\n",
    );
    const install = ["Install ", { type: "code", children: ["vuesho"] }];
    expect(toc).toEqual([
      { title: install, depth: 2, url: "#install-vuesho" },
      { title: install, depth: 2, url: "#install-vuesho-1" },
      { title: "Use  x ", depth: 3, url: "#use" },
    ]);
    expect(html).toContain('<h3 id="use">Use 1</h3>');
  });

  test("headings: a title in the table of contents keeps code, emphasis, strikethrough and components, and the text of the rest", async () => {
    const { toc } = await render(
      '## **Bold `code`** and _em_ ~~old~~ [a `link`](/x) <Badge color="green" :size="2" @click="go">new</Badge> <Note title="T &amp; U" /> ![image](/a.png)\n\n<script setup>\nconst go = () => {};\n</script>\n',
    );
    expect((toc as TOCEntry[])[0]!.title).toEqual([
      { type: "strong", children: ["Bold ", { type: "code", children: ["code"] }] },
      " and ",
      { type: "em", children: ["em"] },
      " ",
      { type: "del", children: ["old"] },
      " a ",
      { type: "code", children: ["link"] },
      " ",
      // A component keeps its static props.
      { type: "component", name: "Badge", props: { color: "green" }, children: ["new"] },
      " ",
      { type: "component", name: "Note", props: { title: "T & U" }, children: [] },
      " ",
    ]);
    // With a value, the title keeps them too, the texts beside each other one text.
    const shown = await render(
      "## Use {{ framework }} <Badge>new</Badge>\n",
      undefined,
      undefined,
      {
        params: ["framework"],
        props: { framework: "vue" },
      },
    );
    expect((shown.toc as TOCEntry[])[0]!.title).toEqual([
      "Use vue ",
      { type: "component", name: "Badge", props: {}, children: ["new"] },
    ]);
  });

  test("headings: the module exports the components that the table of contents names, which the page has", async () => {
    const out = await compile(`<script setup lang="ts">
import { defineComponent, h } from "vue";
import { Card as Own } from "@vuesho/testing/page-components";

const Local = defineComponent((_, { slots }) => () => h("i", slots.default?.()));
</script>

## Pricing <Badge color="green">new</Badge> <Tabs.Tab>tab</Tabs.Tab>

## Mine <Own /> <Local>local</Local>

## Only listed <Note /> [toc]
`);
    const { tocComponents } = (await dataOf(out)) as { tocComponents: Record<string, unknown> };
    // The components of the components module, one only a heading of the table of contents names, and an import of
    // the page, by the names of their roots. A component that `<script setup>` declares isn't one of the module.
    expect(Object.keys(tocComponents)).toEqual(["Badge", "Tabs", "Own", "Note"]);
    const fixtures = (await import(componentsModule)) as Record<string, unknown>;
    expect(tocComponents.Badge).toBe(fixtures.Badge);
    expect(tocComponents.Note).toBe(fixtures.Note);
    expect(tocComponents.Own).toBe(fixtures.Card);
    // A page whose table of contents names no component exports none.
    expect(await dataOf(await compile("## Plain `code`\n"))).not.toHaveProperty("tocComponents");

    // A heading only in the table of contents names components as the page does.
    expect(await problems("## Only listed <Nope /> [toc]\n")).toEqual(["E-UNKNOWN-COMPONENT@1:1"]);
  });

  test("code: tabs of one value, a group, and the commands of package managers", async () => {
    const { html } = await render(
      '```ts tab="A" tab-group="lang"\nconst a = 1;\n```\n\n```ts tab="A"\nconst b = 2;\n```\n\n```npm\nnpm i vuesho\n```\n',
      fumadocs,
    );
    expect(html).toContain('<div data-c="CodeBlockTabs" defaultvalue="A" groupid="lang" persist>');
    expect(html.match(/data-c="CodeBlockTabsTrigger"/g)).toHaveLength(5);
    expect(html.match(/data-c="CodeBlockTab" value="A"/g)).toHaveLength(1);
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("pnpm add vuesho");
    expect(text).toContain("bun add vuesho");
    const grouped = await render(
      '```npm tab-group="manager" title="Install"\nnpm i vuesho\n```\n',
      fumadocs,
    );
    expect(grouped.html).toContain(
      '<div data-c="CodeBlockTabs" defaultvalue="npm" groupid="manager" persist>',
    );
    expect(grouped.html.match(/title="Install"/g)).toHaveLength(4);
    expect(grouped.html).not.toContain("tab-group");
  });

  test("code: the code blocks with a tab among the children of `<Tabs>` or `<CodeBlockTabs>` are its tabs", async () => {
    const fence = (lang: string, tab: string) =>
      `\`\`\`${lang} tab="${tab}"\nconst a = 1;\n\`\`\`\n`;
    const tags = (html: string) => [...html.matchAll(/data-c="(\w+)"/g)].map((match) => match[1]);
    // With `items`, `<Tabs>` renders the triggers itself, so each tab is a `Tab`.
    const items = await render(
      `<Tabs :items="['A', 'B']">\n\n${fence("ts", "A")}\n${fence("js", "B")}\n</Tabs>\n`,
      fumadocs,
    );
    expect(tags(items.html)).toEqual(["Tabs", "Tab", "pre", "Tab", "pre"]);
    expect(items.html).toContain('<div data-c="Tab" value="B">');
    const plain = await render(
      `<Tabs>\n\n${fence("ts", "A")}\n${fence("js", "B")}\n</Tabs>\n`,
      fumadocs,
    );
    expect(tags(plain.html)).toEqual([
      "Tabs",
      "TabsList",
      "TabsTrigger",
      "TabsTrigger",
      "TabsContent",
      "pre",
      "TabsContent",
      "pre",
    ]);
    expect(plain.html).toContain('<div data-c="TabsTrigger" value="A">A</div>');
    const own = await render(
      `<CodeBlockTabs defaultValue="B" groupId="lang">\n\n${fence("ts", "A")}\n${fence("js", "B")}\n</CodeBlockTabs>\n`,
      fumadocs,
    );
    expect(tags(own.html)).toEqual([
      "CodeBlockTabs",
      "CodeBlockTabsList",
      "CodeBlockTabsTrigger",
      "CodeBlockTabsTrigger",
      "CodeBlockTab",
      "pre",
      "CodeBlockTab",
      "pre",
    ]);
    expect(own.html).toContain('<div data-c="CodeBlockTabs" defaultvalue="B" groupid="lang">');
    // Only direct children become tabs, so a code block in a callout inside `<Tabs>` has tabs of its own.
    const deeper = await render(
      `<Tabs>\n<Callout>\n\n${fence("ts", "A")}\n</Callout>\n</Tabs>\n`,
      fumadocs,
    );
    expect(tags(deeper.html)).toEqual([
      "Tabs",
      "Callout",
      "CodeBlockTabs",
      "CodeBlockTabsList",
      "CodeBlockTabsTrigger",
      "CodeBlockTab",
      "pre",
    ]);
  });

  test("code: the code blocks of files `<include>` gives are tabs with their neighbours", async () => {
    const { html } = await render(
      '<include lang="ts" meta=\'tab="A"\'>./region.ts</include>\n\n```js tab="B"\nconst b = 1;\n```\n',
      fumadocs,
    );
    expect(html.match(/data-c="CodeBlockTabs"/g)).toHaveLength(1);
    expect(html.match(/data-c="CodeBlockTab" value/g)).toHaveLength(2);
  });

  test("a host after `www.` is a link, as in GFM, while other words with a dot stay text", async () => {
    const { html } = await render(
      "See www.vuejs.org/guide, www.example.com. And vite.config.ts.\n",
    );
    expect(html).toContain('href="http://www.vuejs.org/guide"');
    expect(html).toContain('href="http://www.example.com"');
    expect(html).not.toContain("http://vite.config.ts");
  });

  test("include: an included file is read from its own folder, and the core rules run once over the whole page", async () => {
    const bang = (md: MarkdownIt) =>
      md.core.ruler.push("bang", (state) => {
        for (const [i, token] of state.tokens.entries()) {
          if (token.type === "heading_open") state.tokens[i + 1]!.children!.at(-1)!.content += "!";
        }
      });
    const options: MarkdownOptions = { markdownItPlugins: [bang] };
    const { html, markdown, structuredData } = await render(
      "# Page\n\n<include>./shared/included.md</include>\n",
      options,
    );
    expect(html).toContain(">Page!</h1>");
    expect(html).toContain(">Included!</h2>");
    // The image of the included file is its neighbour, in the page and in its Markdown.
    expect(html).toMatch(/<img alt="pic" src="[^"]*\/shared\/pic\.png"/);
    expect(markdown).toMatch(/!\[pic\]\([^)]*\/shared\/pic\.png\)/);
    const data = structuredData as { contents: { content: string }[] };
    expect(data.contents.map((item) => item.content)).toContain("> quoted text");
  });

  test('include: a core rule before the include, like one `after("inline")`, runs on each included file too', async () => {
    // This is how `markdown-it-footnote` registers its tail rule, which reads what the inline rules made.
    const files: string[] = [];
    const shout = (md: MarkdownIt) =>
      md.core.ruler.after("inline", "shout", (state) => {
        files.push(path.basename((state.env as { file: string }).file));
        for (const token of state.tokens) {
          for (const child of token.children ?? []) {
            if (child.type === "text") child.content = child.content.toUpperCase();
          }
        }
      });
    // The files of one compile.
    const { html } = await render("# Page\n\n<include>./shared/included.md</include>\n", {
      markdownItPlugins: [shout],
    });
    expect(html).toContain(">PAGE</h1>");
    expect(html).toContain(">INCLUDED</h2>");
    expect(files).toEqual(["page.md", "included.md"]);
  });

  test("include: the section under a step heading is by the id the heading has, with the tag of the step", async () => {
    writeFileSync(
      path.join(out, "steps.md"),
      "## Install [step]\n\nRun it.\n\n## Next [step]\n\nMore.\n",
    );
    const { html } = await render(
      "<include>./steps.md#install-step</include>\n",
      fumadocs,
      undefined,
      {
        filePath: path.join(out, "page.md"),
      },
    );
    expect(html).toContain('<h2 id="install-step">Install</h2>');
    expect(html).toContain("Run it.");
    expect(html).not.toContain("More.");
  });

  test("include: a relative URL that Vue imports, of an element of an included file, is from that file", async () => {
    mkdirSync(path.join(out, "sub"), { recursive: true });
    writeFileSync(
      path.join(out, "sub", "media.md"),
      '<img src="./a.png" srcset="./a.png 1x, ./b.png 2x" />\n\n<video poster="../p.png" src="./v.mp4"></video>\n',
    );
    for (const file of ["sub/a.png", "sub/b.png", "sub/v.mp4", "p.png"]) {
      writeFileSync(path.join(out, file), "");
    }
    const { html } = await render("<include>./sub/media.md</include>\n", undefined, undefined, {
      filePath: path.join(out, "page.md"),
    });
    const url = (file: string) => `[^"]*${file.replace(".", "\\.")}`;
    expect(html).toMatch(
      new RegExp(
        `<img src="${url("/sub/a.png")}" srcset="${url("/sub/a.png")} 1x, ${url("/sub/b.png")} 2x">`,
      ),
    );
    expect(html).toMatch(
      new RegExp(`<video poster="${url(out)}/p\\.png" src="${url("/sub/v.mp4")}">`),
    );
  });

  test("include: a file of another kind is a code block of it, or of a region of it", async () => {
    const { html } = await render("<include>./region.ts#main</include>\n");
    expect(html).toContain("value");
    expect(html).not.toContain("before");
  });

  test("include: a `<section id>` at any depth, like inside a list item, at the level of the include", async () => {
    writeFileSync(
      path.join(out, "nested.md"),
      '- Before\n- <section id="item">\n\n  The **item**.\n\n  </section>\n- After\n',
    );
    const { html } = await render(
      "# Page\n\n<include>./nested.md#item</include>\n\n- <include>./nested.md#item</include>\n",
      undefined,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(html).toContain(
      '<h1 id="page">Page</h1><p>The <strong>item</strong>.</p><ul><li><p>The <strong>item</strong>.</p></li></ul>',
    );
    expect(html).not.toContain("Before");
    expect(html).not.toContain("After");
  });

  test("include: a file with CRLF line endings has its problems at its own lines", async () => {
    // The file is written here, since the formatter of the repository would change its line endings.
    const lines = ["---", "title: Part", "---", "", "## Part", "", "| a | b |", "| - | - |"];
    lines.push("| 1 | [l](/x) |", "", "<Callout>", "unclosed", "");
    writeFileSync(path.join(out, "crlf.md"), lines.join("\r\n"));
    const error = await compile(
      "<include>./crlf.md</include>\n",
      undefined,
      path.join(out, "page.md"),
    ).catch((error: MarkdownError) => error);
    expect(
      (error as MarkdownError).diagnostics.map(
        (item) => `${path.basename(item.file)}@${item.line}:${item.column}`,
      ),
    ).toEqual(["crlf.md@11:1"]);
  });

  test("a page with CRLF line endings compiles as the same page with LF ones", async () => {
    const lf =
      "---\ntitle: Hi\n---\n\n## Title\n\n| a | b |\n| - | - |\n| 1 | [l](/x) |\n\nText.\n";
    const crlf = lf.replaceAll("\n", "\r\n");
    const [a, b] = await Promise.all([render(lf), render(crlf)]);
    expect(b).toEqual(a);
    expect(await problems(`${crlf}\r\n<Tabs>\r\n`)).toEqual(["E-ELEMENT-UNCLOSED@13:1"]);
  });

  test("search data: headings, records under them, tables by row, and the elements search keeps", async () => {
    const { structuredData } = await render(
      'Intro [a link](/x) and ![an image](/a.png).\n\n## Usage\n\n<Card title="Go" href="/go" />\n\n<Badge>Text</Badge>\n\n| a | b |\n| - | - |\n| 1 | 2 |\n',
    );
    expect(structuredData).toEqual({
      contents: [
        { content: "Intro a link and ." },
        { heading: "usage", content: '<Card title="Go" href="/go" />' },
        { heading: "usage", content: "Text" },
        {
          heading: "usage",
          content: "| a   | b   |\n| --- | --- |\n| 1   | 2   |",
          table: "table-0",
        },
      ],
      headings: [{ id: "usage", content: "Usage" }],
    });
  });

  test("the Markdown of a page: what it renders, without its frontmatter and its blocks, each heading with its id", async () => {
    const { markdown } = await render(
      "---\ntitle: Hi\n---\n\n## Install [#setup]\n\n<script setup>\nconst a = 1;\n</script>\n\nText {{ a }}.\n\n<style scoped>\np { color: red; }\n</style>\n",
    );
    expect(markdown).toBe("## Install [#setup]\n\nText 1.\n");
  });

  test("the Markdown of a page has the values of `<script setup>` in its headings, with their ids", async () => {
    const { html, markdown } = await render(
      "## {{ name }}\n\n## Use {{ name }} [#use]\n\n<script setup>\nconst name = 'Vuesho';\n</script>\n",
    );
    expect(html).toBe('<h2 id="vuesho">Vuesho</h2><h2 id="use">Use Vuesho</h2>');
    expect(markdown).toBe("## Vuesho [#vuesho]\n\n## Use Vuesho [#use]\n");
  });

  test("`npmPlugin()` with its own package managers and a group, and the Markdown keeps the `npm` block", async () => {
    const packageManagers = [
      { name: "npm", command: (code: string) => code },
      { name: "pnpm", command: (code: string) => code.replace(/^npm (i|install)\b/gm, "pnpm add") },
      // A manager without a command for the block has no tab.
      { name: "Yarn", value: "yarn", command: () => undefined },
      {
        name: "Deno",
        value: "deno",
        command: (code: string) => code.replace(/^npm (i|install) /gm, "deno add npm:"),
      },
    ];
    const options: MarkdownOptions = {
      markdownItPlugins: [[npm, { packageManagers, persist: { id: "package-manager" } }]],
    };
    const source = "## Install\n\n```npm\nnpm i vuesho\n```\n";
    const { html, markdown } = await render(source, options);
    expect(html).toContain(
      '<div data-c="CodeBlockTabs" defaultvalue="npm" groupid="package-manager" persist>',
    );
    expect(
      [...html.matchAll(/data-c="CodeBlockTabsTrigger" value="(\w+)">(\w+)</g)].map((m) => [
        m[1],
        m[2],
      ]),
    ).toEqual([
      ["npm", "npm"],
      ["pnpm", "pnpm"],
      ["deno", "Deno"],
    ]);
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("pnpm add vuesho");
    expect(text).toContain("deno add npm:vuesho");
    expect(markdown).toBe("## Install [#install]\n\n```npm\nnpm i vuesho\n```\n");

    // The block's own group comes first.
    const own = await render('```npm tab-group="mine"\nnpm i vuesho\n```\n', options);
    expect(own.html).toContain('groupid="mine"');
  });

  test("without the plugins of tabs and steps, their syntax is a code block and a heading", async () => {
    const { html } = await render(
      '## Install [step]\n\n```ts tab="A"\nconst a = 1;\n```\n\n```npm\nnpm i vuesho\n```\n',
    );
    expect(html).not.toContain("CodeBlockTabs");
    expect(html).not.toContain('data-c="Steps"');
    expect(html).toContain("Install [step]</h2>");
  });

  // The transformer of "Icons" in the docs of Markdown, with the built-in highlighter and with Shiki.
  test('a transformer with `enforce: "post"` replaces or removes the icon of a code block', async () => {
    const icons: ShikiTransformer = {
      name: "icons",
      enforce: "post",
      pre(pre) {
        if (this.options.lang === "sh") pre.properties.icon = `<svg viewBox="0 0 24 24">…</svg>`;
        else delete pre.properties.icon;
      },
    };
    const source = "```sh\nls\n```\n\n```ts\nlet a;\n```\n";
    const before = await render(source);
    expect(before.html.match(/icon="/g)).toHaveLength(2);
    for (const highlight of [
      { transformers: [icons] },
      {
        transformers: [icons],
        highlighter: ({ transformers }: { transformers: ShikiTransformer[] }) =>
          createShikiHighlighter(() => createHighlighter({ themes: [], langs: [] }), {
            transformers,
          }),
      },
    ]) {
      const { html } = await render(source, { highlight });
      expect(html.match(/icon="[^"]*"/g)).toEqual([
        'icon="&lt;svg viewBox=&quot;0 0 24 24&quot;&gt;…&lt;/svg&gt;"',
      ]);
    }
  });
});

describe("what a plugin of markdown-it gives the page", () => {
  const token = (state: StateCore, type: string, tag: string, nesting: 1 | 0 | -1) =>
    Object.assign(new state.Token(type, tag, nesting), { markup: tag === "h2" ? "##" : "" });
  const inline = (state: StateCore, content: string) =>
    Object.assign(new state.Token("inline", "", 0), {
      content,
      children: [Object.assign(new state.Token("text", "", 0), { content })],
    });

  /**
   * A test plugin whose rule runs after the inline rules, so it runs on each included file too. It turns a paragraph
   * `@table name` into a `<Card>` with a heading and a paragraph, and gives it Markdown and search records like a type
   * table. `@bad` reports a problem. `@read file` is replaced by the text of that file, which becomes a dependency of
   * the page.
   */
  const plugin =
    (where: "inline" | "end") =>
    (md: MarkdownIt): void => {
      const rule = (state: StateCore) => {
        const tokens = state.tokens;
        const env = state.env as MarkdownEnv;
        for (let i = tokens.length - 1; i >= 0; i--) {
          const open = tokens[i]!;
          if (open.type !== "paragraph_open") continue;
          const text = tokens[i + 1]!.content;
          if (text === "@bad") diagnose(state, open, "E-FIXTURE", "`@bad` is bad.");
          const read = /^@read (\S+)$/.exec(text)?.[1];
          if (read) {
            const file = path.resolve(path.dirname(env.file), read);
            env.dependencies.push(file);
            tokens[i + 1]!.children = inline(state, readFileSync(file, "utf8").trim()).children;
          }
          const name = /^@table (\w+)$/.exec(text)?.[1];
          if (!name) continue;
          const card = createVueElement(state, "Card", { title: name }, 1, open, {
            markdown: `### ${name}\n\n| Prop | Type |\n| --- | --- |\n| a | string |\n`,
          });
          getStructuredData(card).push(
            {
              heading: `type-table-${name}-a`,
              content: "| a | string |",
              table: `type-table-${name}`,
            },
            { content: `The table ${name}.` },
          );
          tokens.splice(
            i,
            3,
            card,
            token(state, "heading_open", "h2", 1),
            inline(state, `Inside ${name}`),
            token(state, "heading_close", "h2", -1),
            token(state, "paragraph_open", "p", 1),
            inline(state, "Rendered."),
            token(state, "paragraph_close", "p", -1),
            createVueElement(state, "Card", {}, -1, open),
          );
        }
      };
      if (where === "inline") md.core.ruler.after("inline", "fixture", rule);
      else md.core.ruler.push("fixture", rule);
    };
  const options: MarkdownOptions = { markdownItPlugins: [plugin("inline")] };

  test("the Markdown of an element with outputs has the values of its expressions, `<script setup>` ones too", async () => {
    const versions = (md: MarkdownIt) =>
      md.core.ruler.after("inline", "versions", (state) => {
        const tokens = state.tokens;
        const at = tokens.findIndex((token) => token.content === "@version");
        if (at < 1) return;
        const open = tokens[at - 1]!;
        tokens.splice(
          at - 1,
          3,
          createVueElement(state, "Card", {}, 1, open, {
            markdown: [
              "Install ",
              { expression: "framework" },
              " ",
              { expression: "count" },
              "\n\n",
            ],
          }),
          createVueElement(state, "Card", {}, -1, open),
        );
      });
    const source = "Intro.\n\n@version\n\n<script setup>\nconst count = 1;\n</script>\n";
    const { markdown } = await render(source, { markdownItPlugins: [versions] }, undefined, {
      params: ["framework"],
      props: { framework: "astro" },
    });
    expect(markdown).toBe("Intro.\n\nInstall astro 1\n");
  });

  test("an element with outputs renders its content, and the page has its Markdown and its records in its place, and its headings in the table of contents", async () => {
    const source = "# Page\n\nIntro.\n\n@table Size\n\n## After\n\nEnd.\n";
    const { html, markdown, toc, structuredData } = await render(source, options);
    expect(html).toBe(
      '<h1 id="page">Page</h1><p>Intro.</p><div data-c="Card" title="Size"><h2 id="inside-size">Inside Size</h2><p>Rendered.</p></div><h2 id="after">After</h2><p>End.</p>',
    );
    expect(markdown).toBe(
      "# Page [#page]\n\nIntro.\n\n### Size\n\n| Prop | Type |\n| --- | --- |\n| a | string |\n\n## After [#after]\n\nEnd.\n",
    );
    expect(toc).toEqual([
      { title: "Page", url: "#page", depth: 1 },
      { title: "Inside Size", url: "#inside-size", depth: 2 },
      { title: "After", url: "#after", depth: 2 },
    ]);
    expect(structuredData).toEqual({
      headings: [
        { id: "page", content: "Page" },
        { id: "after", content: "After" },
      ],
      contents: [
        { heading: "page", content: "Intro." },
        { heading: "type-table-Size-a", content: "| a | string |", table: "type-table-Size" },
        { heading: "page", content: "The table Size." },
        { heading: "after", content: "End." },
      ],
    });
  });

  test("an element with outputs in a branch: its Markdown and its records are those of the arm that renders", async () => {
    const page = [
      "## Deploy on {{ framework }}",
      "",
      "<template v-if=\"framework === 'astro'\">",
      "",
      "@table Size",
      "",
      "</template>",
      "",
      "## After",
      "",
    ].join("\n");
    const [astro, waku] = await renderAll({
      source: page,
      options,
      dir: fixtures,
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    });
    expect(astro!.html).toContain('<h2 id="inside-size">Inside Size</h2>');
    expect(waku!.html).not.toContain("Inside Size");
    expect(astro!.toc).toEqual([
      { title: "Deploy on astro", url: "#deploy-on-astro", depth: 2 },
      { title: "Inside Size", url: "#inside-size", depth: 2 },
      { title: "After", url: "#after", depth: 2 },
    ]);
    const contents = (page: typeof astro) =>
      (page!.structuredData as { contents: unknown[] }).contents;
    expect(contents(astro)).toEqual([
      { heading: "type-table-Size-a", content: "| a | string |", table: "type-table-Size" },
      { heading: "deploy-on-astro", content: "The table Size." },
    ]);
    expect(contents(waku)).toEqual([]);
    expect(astro!.markdown).toBe(
      "## Deploy on astro [#deploy-on-astro]\n\n### Size\n\n| Prop | Type |\n| --- | --- |\n| a | string |\n\n## After [#after]\n",
    );
    expect(waku!.markdown).toBe("## Deploy on waku [#deploy-on-waku]\n\n## After [#after]\n");
  });

  test("an element with outputs in a file the page includes is in the Markdown of the page", async () => {
    writeFileSync(path.join(out, "table.md"), "Before.\n\n@table Color\n");
    const { markdown } = await render(
      "# Page\n\n<include>./table.md</include>\n\nEnd.\n",
      options,
      undefined,
      { filePath: path.join(out, "page.md") },
    );
    expect(markdown).toBe(
      "# Page [#page]\n\nBefore.\n\n### Color\n\n| Prop | Type |\n| --- | --- |\n| a | string |\n\nEnd.\n",
    );
  });

  test.each(["inline", "end"] as const)(
    "a problem a plugin reports is at its line, in the page and in a file it includes, in one error (rule at the %s)",
    async (where) => {
      writeFileSync(path.join(out, "bad.md"), "Text.\n\n@bad\n");
      const error = await compile(
        "# Page\n\n  @bad\n\n<include>./bad.md</include>\n",
        { markdownItPlugins: [plugin(where)] },
        path.join(out, "page.md"),
      ).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(MarkdownError);
      expect(
        (error as MarkdownError).diagnostics.map(
          (item) => `${path.basename(item.file)}:${item.code}@${item.line}:${item.column}`,
        ),
      ).toEqual(["page.md:E-FIXTURE@3:3", "bad.md:E-FIXTURE@3:1"]);
    },
  );

  test("a file a plugin reads is a dependency of the page", async () => {
    writeFileSync(path.join(out, "read.txt"), "From a file.\n");
    const { dependencies } = await compile(
      "@read ./read.txt\n",
      options,
      path.join(out, "page.md"),
    );
    expect([...dependencies.keys()]).toEqual([path.join(out, "read.txt")]);
    const { html, markdown } = await render("@read ./read.txt\n", options, undefined, {
      filePath: path.join(out, "page.md"),
    });
    expect(html).toBe("<p>From a file.</p>");
    expect(markdown).toBe("From a file.\n");
  });
});

describe("the components of the pages", () => {
  test("a page renders the components it uses, and the elements of Markdown they replace", async () => {
    const { html } = await render(
      "[a](/x)\n\n<Callout>Hi</Callout>\n\n<Steps></Steps>\n\n```txt\nx\n```\n",
    );
    expect(html).toMatch(
      /^<p><a data-c="a" href="\/x">a<\/a><\/p><aside data-c="Callout">Hi<\/aside><ol data-c="Steps"><\/ol><pre data-c="pre"/,
    );
  });

  /** A runner of the modules of a server's environment, as `vuesho run` makes one. */
  function runIn(environment: DevEnvironment) {
    const runner = new ModuleRunner(
      {
        transport: { invoke: (payload) => environment.hot.handleInvoke(payload) },
        hmr: false,
        createImportMeta: createNodeImportMeta,
      },
      new ESModulesEvaluator(),
    );
    onTestFinished(() => runner.close());
    return runner;
  }

  const config = (plugins: string) => `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

export default createSite(defineDocs().toSource()).plugins(${plugins});
`;
  const component = (name: string) =>
    `<template><span class="${name}"><slot /></span></template>\n`;

  test("a page imports each component it uses from where it lives, and the elements nothing replaces stay elements", async () => {
    // The pages are outside the collection of the site, so the server of the site starts without their frontmatter.
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n",
      "vuesho.config.ts": config('{ name: "acme", components: { Badge: "/src/acme.ts" } }'),
      "src/acme.ts": 'export const Badge = { name: "Badge", render: () => null };\n',
      "src/components/content/Note.vue": component("note"),
      "src/components/content/blockquote.vue": component("quote"),
      "src/page.md": "<Note />\n\n<Badge />\n\n<Callout />\n\n> Quote\n\nText.\n",
    });
    const server = await startDev(root);
    const { code } = (await server.environments.client.transformRequest("/src/page.md"))!;
    const imports = [...code.matchAll(/import \{ (.*?) \} from "([^"]+)"/g)].map(
      ([, names, from]) => `${names} from ${from!.replace(/^.*\/(src|dist)\//, "$1/")}`,
    );
    expect(imports).toEqual(
      expect.arrayContaining([
        "default as Note from src/components/content/Note.vue",
        "Badge from src/acme.ts",
        "Callout from dist/markdown/components.js",
        "default as Md_blockquote from src/components/content/blockquote.vue",
      ]),
    );
    // `p` is an element, which Vue hoists.
    expect(code).not.toContain("Md_p");

    // The server's Markdown forms find a component's name among them all.
    const set = await runIn(server.environments.ssr!).import<{ default: Record<string, unknown> }>(
      "virtual:vuesho/components",
    );
    expect(Object.keys(set.default)).toEqual(
      expect.arrayContaining(["Callout", "a", "Badge", "Note", "blockquote"]),
    );
  });

  test("a capitalized tag that nothing provides fails at its line", async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n",
      "src/page.md": "Text.\n\n<Nope />\n",
    });
    const ssr = (await startDev(root)).environments.ssr!;
    await expect(ssr.transformRequest("/src/page.md")).rejects.toThrow(
      "[Vuesho] src/page.md:3:1: `<Nope>` is not a component of the pages or an import of the page: check its name, add it to src/components/content/, or import it in `<script setup>`. (E-UNKNOWN-COMPONENT)",
    );
  });

  test.each([
    [
      { "src/components/content/badge.vue": component("badge") },
      'The component "/src/components/content/badge.vue" is named "badge", which a page can\'t use: name a component with a capital, like "Badge", or after the element of Markdown it replaces, like "blockquote".',
    ],
    [
      {
        "src/components/content/Badge.vue": component("badge"),
        "src/components/content/Badge.ts": "export default {};\n",
      },
      '"/src/components/content/Badge.ts" and "/src/components/content/Badge.vue" are both the component "Badge": keep one.',
    ],
    [
      { "vuesho.config.ts": config('{ name: "acme", components: { helper: "/src/acme.ts" } }') },
      'The component `components.helper` of the plugin "acme" is named "helper", which a page can\'t use: name a component with a capital, like "Badge", or after the element of Markdown it replaces, like "blockquote".',
    ],
  ])("a component of a name a page can't use fails with the fix", async (files, message) => {
    const root = await writeProject({ "content/index.md": "---\ntitle: Home\n---\n", ...files });
    const ssr = (await startDev(root)).environments.ssr!;
    await expect(runIn(ssr).import("virtual:vuesho/components")).rejects.toThrow(message);
  });

  test("adding a component to a folder of the components of the pages, or removing it, restarts the dev server", async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n",
      "src/page.md": "Text.\n",
    });
    const server = await startDev(root);
    const { client } = server.environments;
    await client.transformRequest("/src/page.md");
    const plugin = server.config.plugins.find(({ name }) => name === "vuesho")!;
    let restarts = 0;
    const change = (type: string, name: string) =>
      (plugin.hotUpdate as Function).call(
        { environment: client },
        {
          type,
          file: path.join(server.config.root, name),
          modules: [],
          server: { environments: { client }, restart: async () => void restarts++ },
        },
      );
    expect(change("create", "src/components/content/Note.vue")).toEqual([]);
    expect(change("delete", "src/components/content/Note.vue")).toEqual([]);
    expect(change("update", "src/components/content/Note.vue")).toBeUndefined();
    expect(change("create", "src/components/Other.vue")).toBeUndefined();
    expect(restarts).toBe(2);
  });

  test("the built-in components are the exports of `vuesho/components`", async () => {
    const builtIns = await import("../../src/markdown/components");
    expect(Object.keys(markdownPlugin().components!).sort()).toEqual(Object.keys(builtIns).sort());
  });
});

describe("params", () => {
  const page = [
    "## Deploy on {{ framework }}",
    "",
    "<template v-if=\"framework === 'astro'\">",
    "",
    "Add an adapter.",
    "",
    "</template>",
    "",
    "{{ name }}",
    "",
    "<script setup>",
    "const name = `Hosting ${framework}`;",
    "</script>",
  ].join("\n");

  test("a page of a dynamic file receives its params as props, in its template and its script", async () => {
    const { html } = await render(page, undefined, undefined, {
      params: ["framework"],
      props: { framework: "astro" },
    });
    expect(html).toContain("Deploy on astro");
    expect(html).toContain("<p>Add an adapter.</p>");
    expect(html).toContain("<p>Hosting astro</p>");
    expect(
      (
        await render(page, undefined, undefined, {
          params: ["framework"],
          props: { framework: "waku" },
        })
      ).html,
    ).not.toContain("adapter");
  });

  test("a param is named as Vue normalizes a prop", async () => {
    const { html } = await render("{{ myParam }}", undefined, undefined, {
      params: ["my-param"],
      props: { "my-param": "astro" },
    });
    expect(html).toBe("<p>astro</p>");
  });

  test("a binding of the page's script with a param's name is Vue's duplicate declaration, at the author's line", async () => {
    const { component } = await compile(
      "Text.\n\n<script setup>\nconst framework = 1;\n</script>",
      undefined,
      undefined,
      ["framework"],
    );
    const fail = () =>
      compileComponent(component, {
        filename: path.join(fixtures, "page.md"),
        id: "abcd1234",
        module: "page.md",
        ssr: true,
        isProd: true,
      });
    expect(fail).toThrow(/Identifier 'framework' has already been declared/);
    // The generated declaration comes first, so the error is at the page's own declaration.
    let at = 0;
    try {
      fail();
    } catch (error) {
      at = (error as { loc: { line: number } }).loc.line;
    }
    const line = component.scripts.split("\n")[at - 1];
    expect(line).toBe("const framework = 1;");
  });

  test("a page with its own `defineProps()` declares its params in it, with custom props", async () => {
    const own = [
      "{{ framework }} {{ version }}",
      "",
      "<script setup>",
      "defineProps({ framework: String, version: String });",
      "</script>",
    ].join("\n");
    const { html } = await render(own, undefined, undefined, {
      params: ["framework"],
      props: { framework: "astro", version: "v2" },
    });
    expect(html).toBe("<p>astro v2</p>");
  });
});

describe("the Markdown of a page for its props", () => {
  async function markdownOf(source: string, params: string[], ...props: Record<string, unknown>[]) {
    const pages = await renderAll({ source, dir: fixtures, params, props });
    return pages.map((page) => page.markdown);
  }

  test("values, branches, items and `<script setup>` values, as the page renders them", async () => {
    const source = [
      "## Deploy on {{ frameworks[framework] }}",
      "",
      "<template v-if=\"framework === 'astro'\">",
      "",
      "Add an adapter.",
      "",
      "</template>",
      "<template v-else-if=\"framework === 'next'\">",
      "",
      "Use Vercel.",
      "",
      "</template>",
      "<template v-else>",
      "",
      "Any host works.",
      "",
      "</template>",
      "",
      "Run <code v-if=\"framework === 'waku'\">waku build</code> now, {{ count }} times.",
      "",
      '<template v-for="(step, i) in steps">',
      "",
      "{{ i + 1 }}. {{ step }} with {{ tool }}",
      "",
      "</template>",
      "",
      "End.",
      "",
      "<script>",
      'const tool = "npm";',
      "</script>",
      "",
      "<script setup>",
      `import { frameworks, steps } from "${fixtures}/data/frameworks";`,
      'import { ref } from "vue";',
      "const count = ref(2);",
      "</script>",
    ].join("\n");
    const [astro, waku] = await markdownOf(
      source,
      ["framework"],
      { framework: "astro" },
      { framework: "waku" },
    );
    expect(astro).toBe(
      [
        "## Deploy on Astro [#deploy-on-astro]",
        "",
        "Add an adapter.",
        "",
        "Run  now, 2 times.",
        "",
        // A paragraph that starts like a list item, as the page renders it, is escaped.
        "1\\. Install with npm",
        "",
        "2\\. Build with npm",
        "",
        "End.",
        "",
      ].join("\n"),
    );
    expect(waku).toContain("Any host works.\n\nRun <code>waku build</code> now");
    expect(waku).not.toContain("adapter");
  });

  test("a value in a cell of a table is found in its row, also when the page has it before", async () => {
    const source = "{{ framework }}\n\n| Host |\n| - |\n| {{ framework }} |\n";
    const [markdown] = await markdownOf(source, ["framework"], { framework: "waku" });
    expect(markdown).toBe("waku\n\n| Host |\n| ---- |\n| waku |\n");
  });

  test("an image next to the page has the URL the bundler serves, and one of `public/` the base path", async () => {
    vi.stubEnv("BASE_URL", "/docs/");
    onTestFinished(() => void vi.unstubAllEnvs());
    const [markdown] = await markdownOf("![A](./image.png) and ![B](/a.png)\n", [], {});
    expect(markdown).toMatch(/^!\[A\]\([^)]*\/image\.png\) and !\[B\]\(\/docs\/a\.png\)\n$/);
  });

  test("the Markdown of the data module of a page is what the page renders", async () => {
    const out = await compile(
      "# Title\n\nText {{ x }}.\n\n<script setup>\nconst x = 1;\n</script>\n",
    );
    expect(await outputOf(await dataOf(out), "markdown")).toBe("# Title [#title]\n\nText 1.\n");
  });

  test("an expression on lines of a container is found in its source, past the prefix of each line", async () => {
    for (const source of [
      "> Quote {{ frameworks[\n>   framework] }}.\n",
      "> > Nested {{ frameworks[\n> >   framework] }}.\n",
      "- Item {{ frameworks[\n  framework] }}.\n",
      "> Lazy {{ frameworks[\nframework] }}.\n",
    ]) {
      const page = `${source}\n<script setup>\nimport { frameworks } from "${fixtures}/data/frameworks";\n</script>\n`;
      const [markdown] = await markdownOf(page, ["framework"], { framework: "waku" });
      expect(markdown).toContain(" Waku.");
      expect(markdown).not.toContain("{{");
    }
  });

  test("`{{ }}` of a map, a set and an object with a symbol is the text the page renders, Vue's", async () => {
    const value = { map: new Map([[1, 2]]), set: new Set(["a"]), symbol: Symbol("s") };
    const source = `{{ value }}\n\n<script>\nconst value = { map: new Map([[1, 2]]), set: new Set(["a"]), symbol: Symbol("s") };\n</script>\n`;
    const [markdown] = await markdownOf(source, [], {});
    expect(markdown).toBe(`${toDisplayString(value)}\n`);
    const { html } = await render(source);
    expect(html).toContain(
      toDisplayString(value).replaceAll('"', "&quot;").replaceAll(">", "&gt;"),
    );
  });

  test("the aliases of `v-for` over a list are its item and index, as Vue gives them", async () => {
    const source = `<template v-for="(item, index, extra) in list">{{ item }}{{ index }}{{ extra }},</template>\n\n<script>\nconst list = ["a", "b"];\n</script>\n`;
    const [markdown] = await markdownOf(source, [], {});
    expect(markdown).toBe("a0,b1,\n");
  });

  test("the aliases of `v-for` destructure as Vue documents, with defaults, nested patterns and rest elements", async () => {
    const source = [
      '<template v-for="({ id, title: name, tags = [] }, i) in items">{{ id }} {{ name }} {{ tags.length }} {{ i }},</template>',
      "",
      '<template v-for="[first, ...rest] in rows">{{ first }}:{{ rest.length }},</template>',
      "",
      '<template v-for="{ a: { b }, ...others } in nested">{{ b }}{{ others.c }},</template>',
      "",
      '<template v-for="(value, key, index) in record">{{ key }}={{ value }}@{{ index }},</template>',
      "",
      "<script>",
      'const items = [{ id: "a", title: "A" }, { id: "b", title: "B", tags: ["x"] }];',
      "const rows = [[1, 2, 3], [4]];",
      'const nested = [{ a: { b: 1 }, c: "one" }];',
      "const record = { x: 1, y: 2 };",
      "</script>",
    ].join("\n");
    const { html, markdown } = await render(source);
    const expected = "a A 0 0,b B 1 1,1:2,4:0,1one,x=1@0,y=2@1,";
    expect(html).toBe(expected);
    expect(markdown).toBe(`${expected}\n`);
  });

  test("an error of an expression fails the outputs, as it fails the page", async () => {
    const page = `Text.\n\n{{ frameworks[framework].length }}\n\n<script setup>\nimport { frameworks } from "${fixtures}/data/frameworks";\n</script>\n`;
    // The server reads the Markdown of the page for the props of a request.
    const mod = await dataOf(await compile(page, undefined, undefined, ["framework"]));
    await expect(outputOf(mod, "markdown", { framework: "none" })).rejects.toThrow(
      /Cannot read properties of undefined \(reading 'length'\)/,
    );
  });

  test("an error of an expression in an included file fails the outputs, as it fails the page", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vuesho-include-value-"));
    writeFileSync(
      path.join(dir, "part.md"),
      '<script setup>\ndefineProps(["frameworks", "framework"]);\n</script>\n\nPart.\n\n{{ frameworks[framework].length }}\n',
    );
    const page = `Text.\n\n<include :frameworks="frameworks" :framework="framework">./part.md</include>\n\n<script setup>\nimport { frameworks } from "${fixtures}/data/frameworks";\n</script>\n`;
    const mod = await dataOf(
      await compile(page, undefined, path.join(dir, "page.md"), ["framework"]),
    );
    await expect(outputOf(mod, "markdown", { framework: "none" })).rejects.toThrow(
      /Cannot read properties of undefined \(reading 'length'\)/,
    );
  });
});

test("a slug module gives the ids of headings, static and with values, still counted, and those of an included section", async () => {
  const module = path.join(out, "slug.ts");
  writeFileSync(
    module,
    'export default (text: string) => text.toUpperCase().replace(/\\s+/g, "_");\n',
  );
  const slug = (text: string) => text.toUpperCase().replace(/\s+/g, "_");
  writeFileSync(path.join(out, "part.md"), "## Part One\n\nIncluded.\n");
  const filePath = path.join(out, "page.md");
  const compiled = await createCompiler(
    {},
    { slug: { module, slug } },
  )({
    source:
      "## Hello World\n\n## Hello World\n\n## {{ framework }} Guide\n\n## Mine [#own]\n\n<include>./part.md#PART_ONE</include>\n\n[back](#HELLO_WORLD)\n",
    filePath,
    root: out,
    display: "page.md",
    components: new Map(),
    data: true,
    params: ["framework"],
  });
  // The outputs run the slug module for the ids of the headings, which the page takes from the server.
  const mod = (await importPage(compiled, filePath)) as PageModule & CompiledPage;
  const { headingIds } = await renderPageOutputs(mod, { framework: "vue" });
  const app = createSSRApp(mod.default, { framework: "vue" });
  app.provide(appStateKey, { site: {}, shown: { value: undefined } } as never);
  app.provide(headingIdsKey, { ids: headingIds, claimed: new Map() });
  const html = await renderToString(app);
  expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((match) => match[1])).toEqual([
    "HELLO_WORLD",
    "HELLO_WORLD-1",
    "VUE_GUIDE",
    "own",
    "PART_ONE",
  ]);
  expect((await outputOf(mod, "toc", { framework: "react" })).map((item) => item.url)).toEqual([
    "#HELLO_WORLD",
    "#HELLO_WORLD-1",
    "#REACT_GUIDE",
    "#own",
    "#PART_ONE",
  ]);
});

test("`slug` of `markdown` names the slug module of the pages of a collection, the site's by default", async () => {
  const configOf = (slug: string) => `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", markdown: () => ({ slug: "src/lower.ts" }) });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) }).config({
  markdown: { slug: "${slug}" },
});
`;
  const root = await writeProject({
    "vuesho.config.ts": configOf("src/slug.ts"),
    "content/index.md": "---\ntitle: Home\n---\n\n## Hello World\n",
    "blog/post.md": "---\ntitle: Post\n---\n\n## Hello World\n",
    "src/slug.ts":
      'import { sep } from "./sep";\nexport default (text: string) => text.toUpperCase().replaceAll(" ", sep);\n',
    "src/sep.ts": 'export const sep = "_";\n',
    "src/lower.ts": 'export default (text: string) => text.toLowerCase().replaceAll(" ", ".");\n',
  });
  const origin = await listenDev(await startDev(root));
  expect(await (await fetch(origin)).text()).toContain('<h2 id="HELLO_WORLD"');
  expect(await (await fetch(`${origin}/blog/post`)).text()).toContain('<h2 id="hello.world"');

  const missing = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n",
    "blog/post.md": "---\ntitle: Post\n---\n",
    "src/lower.ts": "export default (text: string) => text;\n",
    "vuesho.config.ts": configOf("src/nope.ts"),
  });
  const other = await startDev(missing);
  await expect(other.environments.ssr!.transformRequest("/content/index.md")).rejects.toThrow(
    '`slug` of `markdown` names "src/nope.ts", which doesn\'t exist',
  );
});

describe("the headings, the table of contents and the search data of a page for its props", () => {
  const page = [
    "## Deploy on {{ frameworks[framework] }}",
    "",
    "Build for {{ frameworks[framework] }}.",
    "",
    "<template v-if=\"framework === 'astro'\">",
    "",
    "## Setup",
    "",
    "Add an adapter.",
    "",
    "</template>",
    "<template v-else>",
    "",
    "## Setup",
    "",
    "Nothing to add.",
    "",
    "</template>",
    "",
    "## Setup",
    "",
    "<script setup>",
    `import { frameworks } from "${fixtures}/data/frameworks";`,
    "</script>",
  ].join("\n");

  /** The page rendered for each of `props`. */
  const renderFor = (source: string, ...props: Record<string, unknown>[]) =>
    renderAll({ source, dir: fixtures, params: ["framework"], props });

  test("ids from the text that renders, counted among the headings that render, in the component and its outputs", async () => {
    const [astro, waku] = await renderFor(page, { framework: "astro" }, { framework: "waku" });
    expect(astro!.html).toContain('id="deploy-on-astro"');
    expect(astro!.html.match(/id="setup(-1)?"/g)).toEqual(['id="setup"', 'id="setup-1"']);
    expect(astro!.toc).toEqual([
      { title: "Deploy on Astro", url: "#deploy-on-astro", depth: 2 },
      { title: "Setup", url: "#setup", depth: 2 },
      { title: "Setup", url: "#setup-1", depth: 2 },
    ]);
    expect(waku!.structuredData).toEqual({
      headings: [
        { id: "deploy-on-waku", content: "Deploy on Waku" },
        { id: "setup", content: "Setup" },
        { id: "setup-1", content: "Setup" },
      ],
      contents: [
        { heading: "deploy-on-waku", content: "Build for Waku." },
        { heading: "setup", content: "Nothing to add." },
      ],
    });
    expect(astro!.markdown).toContain(
      "## Setup [#setup]\n\nAdd an adapter.\n\n## Setup [#setup-1]\n",
    );
  });

  test("a branch at the end of the page, before blank lines, is applied in its Markdown", async () => {
    const source =
      "<template v-if=\"framework === 'astro'\">\n\n## A\n\n</template>\n<template v-else>\n\n## E\n\n</template>\n\n";
    const pages = await renderFor(source, { framework: "astro" }, { framework: "waku" });
    expect(pages.map((page) => page.markdown)).toEqual(["## A [#a]\n", "## E [#e]\n"]);
  });

  test("a value in an element search keeps and in a row of a table is evaluated in the records too", async () => {
    const source = [
      "## Hosts",
      "",
      "<Callout>Deploy on {{ frameworks[framework] }}.</Callout>",
      "",
      "| Framework | Command |",
      "| --- | --- |",
      "| {{ frameworks[framework] }} | `build` |",
      "",
      "<script setup>",
      `import { frameworks } from "${fixtures}/data/frameworks";`,
      "</script>",
    ].join("\n");
    const [astro] = await renderFor(source, { framework: "astro" });
    expect(astro!.structuredData).toEqual({
      headings: [{ id: "hosts", content: "Hosts" }],
      contents: [
        { heading: "hosts", content: "<Callout>Deploy on Astro.</Callout>" },
        {
          heading: "hosts",
          content: "| Framework | Command |\n| --------- | ------- |\n| Astro     | `build` |",
          table: "table-0",
        },
      ],
    });
  });

  test("a heading has the same id whether the ids of its page are static or dynamic, its tags read as text", async () => {
    const heading = "## Setup `npm` [!toc]\n\n## Usage {{ note }}\n";
    const plain = await render(heading);
    const branched = await render(
      `${heading}\n<template v-if="framework === 'a'">\n\n## Branch\n\n</template>\n`,
      undefined,
      undefined,
      { params: ["framework"], props: { framework: "a" } },
    );
    for (const { html } of [plain, branched]) {
      expect(html).toContain('id="setup-npm-toc"');
      // A value that renders nothing leaves the text before it, trimmed.
      expect(html).toContain('id="usage"');
    }
    expect(branched.html).toContain('id="branch"');
    // The component, which the browser loads, takes the ids of its headings from the server, and only the module of
    // the server has the outputs component.
    const { component, data } = await compile(
      `${heading}\n<template v-if="framework === 'a'">\n\n## Branch\n\n</template>\n`,
      undefined,
      undefined,
      ["framework"],
    );
    expect(component.scripts).toContain("MdHeading");
    expect(component.scripts).not.toContain("MdRoot");
    expect(data).toContain("?vuesho-outputs");
  });

  test("search and the Markdown have a value of `<script setup>`, as the page renders it", async () => {
    const { html, structuredData, markdown } = await render(
      'Clicked {{ count }} times.\n\n<script setup>\nimport { ref } from "vue";\nconst count = ref(0);\n</script>\n',
    );
    expect(html).toBe("<p>Clicked 0 times.</p>");
    expect(structuredData).toEqual({ headings: [], contents: [{ content: "Clicked 0 times." }] });
    expect(markdown).toBe("Clicked 0 times.\n");
  });

  test("a page without values in its headings and without branches has its table of contents from the compile", async () => {
    const data = await dataOf(await compile("## One\n\nText.\n"));
    expect(data.toc).toEqual([{ title: "One", url: "#one", depth: 2 }]);
    const branched = await dataOf(
      await compile(
        '## One\n\n<template v-if="framework">\n\n## Two\n\n</template>\n',
        undefined,
        undefined,
        ["framework"],
      ),
    );
    expect(branched.toc).toBeUndefined();
    expect(await outputOf(branched, "toc", { framework: "a" })).toEqual([
      { title: "One", url: "#one", depth: 2 },
      { title: "Two", url: "#two", depth: 2 },
    ]);
    expect(await outputOf(data, "toc")).toEqual([{ title: "One", url: "#one", depth: 2 }]);
    expect(await outputOf(data, "search")).toEqual({
      headings: [{ id: "one", content: "One" }],
      contents: [{ heading: "one", content: "Text." }],
    });
  });

  test("the arms of a chain of branches are tabs, each on the condition its arm renders on, and a chain stays whole", async () => {
    const arm = (directive: string, tab: string) => [
      `<template ${directive}>`,
      "",
      `\`\`\`bash tab="${tab}"`,
      tab,
      "```",
      "",
      "</template>",
      "",
    ];
    const npm = ['```bash tab="npm"', "npm", "```", ""];
    const triggers = (html: string) =>
      [...html.matchAll(/data-c="CodeBlockTabsTrigger" value="(\w+)"/g)].map((match) => match[1]);
    const chain = await renderAll({
      source: [
        ...npm,
        ...arm('v-if="a"', "A"),
        ...arm('v-else-if="b"', "B"),
        ...arm("v-else", "C"),
      ].join("\n"),
      options: fumadocs,
      dir: fixtures,
      params: ["a", "b"],
      props: [
        { a: true, b: true },
        { a: false, b: true },
        { a: false, b: false },
      ],
    });
    expect(chain.map((page) => triggers(page.html))).toEqual([
      ["npm", "A"],
      ["npm", "B"],
      ["npm", "C"],
    ]);
    expect(chain.every((page) => page.html.match(/data-c="CodeBlockTabs"/g)!.length === 1)).toBe(
      true,
    );
    // The group would end before an arm of the chain that isn't a tab, so it ends before the chain, which stays whole.
    const split = await renderAll({
      source: [
        ...npm,
        ...arm('v-if="a"', "A"),
        "<template v-else>",
        "",
        "Text.",
        "",
        "</template>",
      ].join("\n"),
      options: fumadocs,
      dir: fixtures,
      params: ["a"],
      props: [{ a: true }, { a: false }],
    });
    expect(split.map((page) => triggers(page.html))).toEqual([["npm", "A"], ["npm"]]);
    expect(split[0]!.html.match(/data-c="CodeBlockTabs"/g)).toHaveLength(2);
    expect(split[1]!.html).toMatch(/<\/div><p>Text\.<\/p>$/);
  });
});

describe("the Markdown forms of components", () => {
  type Outputs = {
    markdown: (scope: object) => Promise<string>;
    structuredData: (scope: object) => Promise<{ contents: { content: string }[] }>;
  };
  /** The outputs of a page for the props of a scope, as the server gives them. */
  const outputsOf = async (source: string, props: Record<string, unknown> = {}) => {
    const at = async (scope: { props: Record<string, unknown> }) => {
      const params = [...new Set([...Object.keys(props), ...Object.keys(scope.props)])];
      const [page] = await renderAll({ source, dir: fixtures, params, props: [scope.props] });
      return page!;
    };
    return {
      markdown: async (scope) => (await at(scope as never)).markdown,
      structuredData: async (scope) =>
        (await at(scope as never)).structuredData as { contents: { content: string }[] },
    } satisfies Outputs;
  };

  test("a component with a form writes it, with its props and the Markdown of its slots; one without is its tag", async () => {
    const { markdown } = await outputsOf(
      [
        "# Page",
        "",
        '<Note :title="`On ${framework}`">',
        "",
        "Use **{{ framework }}**.",
        "",
        "</Note>",
        "",
        '<Card :title="framework" href="/x" @click="go">',
        "",
        "Text.",
        "",
        "</Card>",
        "",
        '<Pair><template #left="{ side }">{{ side }}</template>right</Pair>',
      ].join("\n"),
      { framework: "astro" },
    );
    expect(await markdown({ runtime: {} as never, props: { framework: "astro" } })).toBe(
      [
        "# Page [#page]",
        "",
        "> **On astro**",
        ">",
        "> Use **astro**.",
        "",
        '<Card title="astro" href="/x">',
        "Text.",
        "</Card>",
        "",
        "L | right",
        "",
      ].join("\n"),
    );
  });

  test("the tag of a component is written one way: without presentational attributes and the directives it renders with", async () => {
    const { markdown } = await outputsOf(
      [
        '<Card class="wide" :style="{ color }" title="Static" href="/x" />',
        "",
        '<Card v-if="framework === \'vue\'" title="Vue" :class="x" />',
        '<Card v-else :title="framework" />',
        "",
        '<Card v-if="ready" title="Kept" />',
        "",
        "<Card :title='\"quoted\"' v-bind=\"{ class: 'c', href: `/${framework}` }\" />",
      ].join("\n"),
      { framework: "astro" },
    );
    expect(await markdown({ runtime: {} as never, props: { framework: "astro" } })).toBe(
      [
        '<Card title="Static" href="/x" />',
        "",
        '<Card title="astro" />',
        "",
        // `ready` is undefined, so the page doesn't render the card.
        '<Card title="quoted" href="/astro" />',
        "",
      ].join("\n"),
    );
  });

  test("a component that closes itself has its form for search in the records", async () => {
    const { structuredData } = await outputsOf(
      '## Notes\n\n<Note title="Hi" />\n\n<Card title="Go" />\n',
    );
    expect(
      (await structuredData({ runtime: {} as never, props: {} })).contents.map(
        (item) => item.content,
      ),
    ).toEqual(["Note: Hi", '<Card title="Go" />']);
  });

  test("a component with children on one line has its form for search, with the text of its content", async () => {
    const { structuredData } = await outputsOf(
      '## Notes\n\nSee <Note title="Hi">the **{{ framework }}** guide</Note> first.\n\n<Card title="Go">Text</Card>\n',
      { framework: "astro" },
    );
    expect(
      (await structuredData({ runtime: {} as never, props: { framework: "waku" } })).contents.map(
        (item) => item.content,
      ),
    ).toEqual(["See Note: Hi (the **waku** guide) first.", '<Card title="Go">Text</Card>']);
  });

  test("a rule gives a token search records of its own, in place of those of the token and its content", async () => {
    const records = (md: MarkdownIt) =>
      md.core.ruler.push("records", (state) => {
        for (const token of state.tokens) {
          if (token.type === "fence")
            getStructuredData(token).push({ content: `Code: ${token.info}` });
          if (token.type === "blockquote_open")
            getStructuredData(token).push({ heading: "quotes", content: "A quote." });
        }
      });
    const shown = await render(
      "## Usage\n\n```ts\nlet a;\n```\n\n> ## Inner\n>\n> Quoted.\n\n## After\n\nEnd.\n",
      { markdownItPlugins: [records] },
    );
    expect(shown.structuredData).toEqual({
      headings: [
        { id: "usage", content: "Usage" },
        { id: "after", content: "After" },
      ],
      contents: [
        { heading: "usage", content: "Code: ts" },
        { heading: "quotes", content: "A quote." },
        { heading: "after", content: "End." },
      ],
    });
  });
});

describe("the data module of a page, which the server evaluates", () => {
  /** A compiled page as the module of the server. */
  const moduleOf = async (source: string) =>
    (await importPage(
      await compile(source, undefined, undefined, ["framework"]),
      path.join(fixtures, "page.md"),
    )) as CompiledPage;

  test("a page with values, a loop, a table, components and an include renders its outputs on the server", async () => {
    const page = await moduleOf(
      [
        "## Deploy {{ framework }}",
        "",
        '<template v-for="item in [1, 2]">{{ item }}</template>',
        "",
        "| Host | Size |",
        "| - | - |",
        "| {{ framework.toUpperCase() }} | 2 |",
        "",
        '<Card title="Card">Body</Card>',
        "",
        '<Badge :text="framework" />',
        "",
        '<include :framework="framework">./include-props.md</include>',
      ].join("\n"),
    );
    const mod = page;
    const props = { framework: "waku" };
    expect(await outputOf(mod, "markdown", props)).toBe(
      [
        "## Deploy waku [#deploy-waku]",
        "",
        "12",
        "",
        "| Host | Size |",
        "| ---- | ---- |",
        "| WAKU | 2    |",
        "",
        '<Card title="Card">Body</Card>',
        "",
        '<Badge text="waku" />',
        "",
        "On waku.",
        "",
      ].join("\n"),
    );
    expect(await outputOf(mod, "toc", props)).toEqual([
      { title: "Deploy waku", url: "#deploy-waku", depth: 2 },
    ]);
    expect(await outputOf(mod, "search", props)).toMatchObject({
      headings: [{ id: "deploy-waku", content: "Deploy waku" }],
    });
  });
});

describe("md", () => {
  test("Markdown from a template, its values awaited, dedented as a formatter indents it", async () => {
    const list: MarkdownValue[] = ["a", Promise.resolve("b"), null, false, 1];
    expect(
      await md`
        Values: ${list}
          indented
      `,
    ).toBe("Values: ab1\n  indented");
    expect(await md.linePrefix("> ")`**Title**\n\n${Promise.resolve("Text")}`).toBe(
      "\n> **Title**\n>\n> Text\n\n",
    );
    expect(
      await md.indent(4)`
- item
      `,
    ).toBe("\n    - item\n\n");
    expect(md.fence("a ``` b", "md")).toBe("\n````md\na ``` b\n````\n\n");
    expect([md.code("a"), md.code("a`b"), md.code("`a")]).toEqual(["`a`", "``a`b``", "`` `a ``"]);
    // A `|` of a cell is escaped, in inline code too, which a table of GFM splits at otherwise.
    expect(md.table([["Name", "Type"], ["`mode`", '`"a" | "b"`'], ["a\nb"]])).toBe(
      '\n| Name   | Type         |\n| ------ | ------------ |\n| `mode` | `"a" \\| "b"` |\n| a b    |              |\n\n',
    );
    expect(md.escape("a *b* [c](d) <e> `f` \\ |g| ~h~ _i_")).toBe(
      "a \\*b\\* \\[c\\](d) \\<e\\> \\`f\\` \\\\ \\|g\\| \\~h\\~ \\_i\\_",
    );
  });
});

test("`pageMarkdownSyntax` reads the Markdown of a page with another markdown-it, as the compiler reads a page", () => {
  const reader = markdownIt({ linkify: true }).use(pageMarkdownSyntax);
  const markdown = [
    "## Install  [#setup]",
    "",
    "## Options [toc] [#options]",
    "",
    "Run `npm i{:sh}`, not `{:js}`, see www.vuejs.org.",
    "",
    "- [x]\tDone",
    "- [ ] Next",
    "",
  ].join("\n");
  expect(reader.render(markdown)).toBe(
    [
      '<h2 id="setup">Install</h2>',
      "",
      '<p>Run <code>npm i</code>, not <code>{:js}</code>, see <a href="http://www.vuejs.org">www.vuejs.org</a>.</p>',
      '<ul class="contains-task-list">',
      '<li class="task-list-item"><input type="checkbox" disabled checked /> Done</li>',
      '<li class="task-list-item"><input type="checkbox" disabled /> Next</li>',
      "</ul>",
      "",
    ].join("\n"),
  );
});

test("`buildToc` gives the table of contents of the tokens of another markdown-it, with `[toc]` and without `[!toc]`", () => {
  const reader = markdownIt().use(pageMarkdownSyntax);
  const tokens = reader.parse(
    "## Install [#setup]\n\n### Use `vuesho`\n\n## Hidden [!toc]\n\n## Listed [toc]\n",
    {},
  );
  expect(buildToc(tokens)).toEqual([
    { title: "Install", url: "#setup", depth: 2 },
    { title: ["Use ", { type: "code", children: ["vuesho"] }], url: "#use-vuesho", depth: 3 },
    // The id keeps the text of `[toc]`, as a page of the build has it.
    { title: "Listed", url: "#listed-toc", depth: 2 },
  ]);
});

test("`extractStructuredData` gives the headings and the text of each paragraph under its heading, of another markdown-it", () => {
  const reader = markdownIt().use(pageMarkdownSyntax);
  const tokens = reader.parse(
    "Intro **text**.\n\n## Install [#setup]\n\nRun it.\n\n## Listed [toc]\n\nMore.\n",
    {},
  );
  expect(extractStructuredData(tokens)).toEqual({
    headings: [{ id: "setup", content: "Install" }],
    contents: [
      { content: "Intro text." },
      { heading: "setup", content: "Run it." },
      { heading: "listed-toc", content: "More." },
    ],
  });
});

test("the browser build leaves out the Markdown form of `defineOptions()` or of `export default`, with the imports only it uses", () => {
  // The test checks the code, not the blanks left where the form was.
  const stripped = (source: string, file: string) =>
    stripMarkdownForm(source, file)?.code.replace(/\s+/g, " ");
  const hasForm = (source: string, file: string) =>
    hasMarkdownForm(parseFileScripts(source, file)!.scripts);
  const setup = [
    '<script setup lang="ts">',
    'import { md, useRoute } from "vuesho/client";',
    'import { data } from "./data";',
    "defineOptions({",
    '  name: "Note",',
    "  markdown: ({ props }) => md`**${props.title}** ${data}`,",
    "});",
    "const route = useRoute();",
    "</script>",
    "<template><p>{{ route.path }}</p></template>",
  ].join("\n");
  expect(hasForm(setup, "/x/Note.vue")).toBe(true);
  expect(stripped(setup, "/x/Note.vue")).toBe(
    '<script setup lang="ts"> import { useRoute } from "vuesho/client"; defineOptions({ name: "Note", }); const route = useRoute(); </script> <template><p>{{ route.path }}</p></template>',
  );
  const options = [
    "<script>",
    'import { md } from "vuesho/client";',
    'export default { name: "Card", markdown: () => md`card` };',
    "</script>",
    "<template><div /></template>",
  ].join("\n");
  expect(hasForm(options, "/x/Card.vue")).toBe(true);
  expect(stripped(options, "/x/Card.vue")).toBe(
    '<script> export default { name: "Card", }; </script> <template><div /></template>',
  );
  // A statement only the form reads leaves with it, and one the component reads too stays.
  const helpers = [
    "<script>",
    'import { md } from "vuesho/client";',
    "const bold = (text) => md`**${text}**`;",
    'const label = "Label";',
    'export default { name: "Label", markdown: () => bold(label), data: () => ({ label }) };',
    "</script>",
    "<template><p>{{ label }}</p></template>",
  ].join("\n");
  expect(stripped(helpers, "/x/Label.vue")).toBe(
    '<script> const label = "Label"; export default { name: "Label", data: () => ({ label }) }; </script> <template><p>{{ label }}</p></template>',
  );
  const none = '<script setup>\ndefineOptions({ name: "A" });\n</script>';
  expect(hasForm(none, "/x/A.vue")).toBe(false);
  expect(stripMarkdownForm(none, "/x/A.vue")).toBeUndefined();
  // Vue reads `defineOptions()` in `<script setup>` only, and the options of `export default` in `<script>` only.
  const elsewhere = '<script>\ndefineOptions({ markdown: () => "a" });\n</script>';
  expect(hasForm(elsewhere, "/x/B.vue")).toBe(false);
});

test("a component a Markdown form writes without a form of its own is the tag of its export", async () => {
  // A component of `<script setup>` has no `name` of its own.
  const { code } = compileComponent(
    { scripts: "<script setup>\nconst text = 1;\n</script>\n", template: "<p>{{ text }}</p>" },
    {
      filename: path.join(out, "Plain.vue"),
      id: "plain",
      module: "Plain.vue",
      ssr: true,
      isProd: true,
    },
  );
  const file = path.join(out, `plain${count++}.ts`);
  writeFileSync(file, code);
  const Plain = ((await import(/* @vite-ignore */ file)) as { default: object }).default;
  expect((Plain as { name?: string }).name).toBeUndefined();
  const scopeOf = async (module: Record<string, unknown>) => {
    const { ctx } = await createStart(createSite({ files: [] }), {
      components: async () => module,
    })();
    return { runtime: getRuntime(ctx), readData: async () => undefined };
  };
  const form = ({ component }: MarkdownContext) => component(Plain as never, { a: "1" });
  expect(await renderPageForm(form, {}, await scopeOf({ Badge: Plain }))).toBe('<Badge a="1" />');
  const named = ({ component }: MarkdownContext) => component({ name: "Named" } as never);
  expect(await renderPageForm(named, {}, await scopeOf({}))).toBe("<Named />");
  expect(await renderPageForm(form, {}, await scopeOf({}))).toBe('<Component a="1" />');
});
