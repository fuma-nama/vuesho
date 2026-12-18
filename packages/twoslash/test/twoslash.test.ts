import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHighlighter, type HighlighterCore } from "shiki";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createCache } from "vuesho/config";
import { createShikiHighlighter } from "vuesho/highlight/shiki";
import {
  buildPage,
  compilePage,
  MarkdownError,
  type MarkdownOptions,
  type PageCase,
} from "@vuesho/testing/pages";
import { defaultHoverInfoProcessor, twoslashFileCache, twoslashPlugin } from "../src";
import { getTwoslasherVersions } from "../src/twoslasher";
import {
  transformerTwoslash,
  type TransformerTwoslashOptions,
  type TwoslashFunction,
} from "../src/transformer";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const tmp = mkdtempSync(path.join(tmpdir(), "vuesho-twoslash-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const popups = path.join(fixtures, "stand-in.ts");

// Twoslash resolves the modules of a block from the working folder, which is the root of a site, where `vuesho` runs.
const started = process.cwd();
beforeAll(() => process.chdir(fixtures));
afterAll(() => process.chdir(started));

async function syntaxOf(options: TransformerTwoslashOptions | false = {}) {
  return options ? await twoslashPlugin(options).markdown!() : {};
}

const syntaxes = new Map<string, Promise<MarkdownOptions>>();
function sharedSyntaxOf(options: TransformerTwoslashOptions | false = {}) {
  let data = true;
  const key = JSON.stringify(options, (_, value: unknown) =>
    typeof value === "function" ? (data = false) : value,
  );
  if (!data) return syntaxOf(options);
  if (!syntaxes.has(key)) syntaxes.set(key, syntaxOf(options));
  return syntaxes.get(key)!;
}

interface PageOptions {
  twoslash?: TransformerTwoslashOptions | false;
  markdown?: MarkdownOptions;
  components?: string;
  dir?: string;
}

const page = async (source: string, options: PageOptions = {}): Promise<PageCase> => ({
  source,
  dir: options.dir ?? fixtures,
  components: "components" in options ? options.components : popups,
  options: options.markdown ?? (await sharedSyntaxOf(options.twoslash)),
  highlightedCode: true,
});

async function html(source: string, options?: PageOptions) {
  const result = await buildPage(await page(source, options));
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  return result.pages[0]!.html;
}

async function problems(source: string, options?: PageOptions) {
  try {
    await compilePage(await page(source, options));
    return [];
  } catch (error) {
    if (!(error instanceof MarkdownError)) throw error;
    return error.diagnostics.map(
      (item) => `${item.code}@${path.relative(options?.dir ?? fixtures, item.file)}:${item.line}`,
    );
  }
}

const block = (meta: string, ...lines: string[]) => ["```" + meta, ...lines, "```", ""].join("\n");

const codeText = (page: string) =>
  /<code[^>]*>([\s\S]*?)<\/code><\/pre>/
    .exec(page)![1]!
    .replace(/<[^>]*>/g, "")
    .replace(/&#x27;|&apos;/g, "'");

const popupsOf = (page: string) =>
  [...page.matchAll(/<template>([\s\S]*?)<\/template>/g)].map(([, popup]) =>
    popup!.replace(/ style="[^"]*"/g, ""),
  );

function elementOf(page: string, start: RegExp) {
  const element = new RegExp(
    `${start.source}[\\s\\S]*?</${/^<(\w+)/.exec(start.source)![1]}>`,
  ).exec(page);
  return element?.[0].replace(/ style="[^"]*"/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "<svg/>");
}

const compile = (source: string, syntax: MarkdownOptions) =>
  compilePage({ source, dir: fixtures, components: popups, options: syntax });

describe("code blocks", () => {
  test("a hover is a trigger in the HTML of the code, and its popup is data of the block", async () => {
    const page = await html(
      block("ts twoslash", "const player = { name: 'Alice' };", "player.name;"),
    );
    expect(page).toMatch(/^<pre class="shiki [^"]* twoslash lsp"/);
    expect(page).toMatch(
      /"><div data-c="TwoslashPopups" id="twoslash-[0-9a-f]{8}-0">(<template>[\s\S]*?<\/template>){4}<\/div><code>/,
    );
    const shown = popupsOf(page);
    expect(shown[2]).toBe(shown[0]);
    expect(shown[3]).toBe(shown[1]);
    const id = /<div data-c="TwoslashPopups" id="([^"]+)"/.exec(page)![1];
    expect(page).toContain(
      `<button id="${id}-2" class="twoslash-hover" type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed">player</button>`,
    );
    expect(page).toContain(
      '<template><div class="twoslash shiki fd-codeblock prose-no-margin"><code class="twoslash-popup-code"><span style="--shiki-dark:#e1e4e8;--shiki-light:#24292e">player</span><span style="--shiki-dark:#f97583;--shiki-light:#d73a49">.</span><span style="--shiki-dark:#79b8ff;--shiki-light:#005cc5">name</span>',
    );
  });

  test("the popups of each block have an id of their own, the same code twice too", async () => {
    const ids = (page: string) =>
      [...page.matchAll(/<div data-c="TwoslashPopups" id="([^"]+)"/g)].map((match) => match[1]);
    const page = await html(
      block("ts twoslash", "const a = 1;") + block("ts twoslash", "const a = 1;"),
    );
    const twice = ids(page);
    expect(twice).toHaveLength(2);
    expect(new Set(twice).size).toBe(2);
    const triggers = [...page.matchAll(/<button id="([^"]+)"/g)].map((match) => match[1]);
    expect(triggers).toEqual([`${twice[0]}-0`, `${twice[1]}-0`]);
    expect(ids(await html(block("tsx twoslash", "const a = 1;")))).not.toEqual(twice.slice(0, 1));
  });

  test("a code block without `twoslash` compiles as without the transformer", async () => {
    const source = block("ts", "const a: number = 1;");
    expect(await html(source)).toEqual(await html(source, { twoslash: false }));
  });

  test("a query, a completion, a highlight, a custom tag and an expected error", async () => {
    const page = await html(
      block(
        "ts twoslash",
        "// @errors: 2322 2339",
        "const count: number = 'one';",
        "//    ^?",
        "// @log: counted",
        "console.lo",
        "//        ^|",
        "const total = 1;",
        "//    ^^^^^",
      ),
    );
    expect(page).toContain('<div class="twoslash-meta-line twoslash-query-line nd-copy-ignore">');
    expect(page).toContain('<span class="twoslash-popup-container nd-copy-ignore">');
    expect(page).toContain('<div class="twoslash-meta-line twoslash-error-line nd-copy-ignore">');
    expect(page).toContain("Type 'string' is not assignable to type 'number'.");
    expect(page).toContain('<span class="twoslash-error">');
    expect(page).toContain('<div class="twoslash-tag-line twoslash-tag-log-line nd-copy-ignore">');
    expect(page).toContain('<ul class="twoslash-completion-list nd-copy-ignore">');
    expect(page).toContain(
      '<span class="twoslash-completions-matched">lo</span><span class="twoslash-completions-unmatched">g</span>',
    );
    expect(page).toContain('<span class="highlighted-word twoslash-highlighted">');
    expect(page).not.toMatch(/\^\?|@errors|@log/);
  });

  test("the docs of a popup are Markdown, with their code blocks highlighted", async () => {
    const page = await html(
      block(
        "ts twoslash",
        "/**",
        " * Greets **someone**, see {@link greet}.",
        " *",
        " * ```ts",
        " * greet('Bob');",
        " * ```",
        " * @param name the `name` to greet",
        " */",
        "function greet(name: string) {}",
        "greet('Alice');",
      ),
    );
    expect(page).toContain(
      '<div class="prose prose-sm twoslash-popup-docs"><p>Greets <strong>someone</strong>, see greet.</p>',
    );
    expect(page).toMatch(/<pre class="shiki [^"]*"[^>]*><code><span class="line">/);
    expect(page).toContain(
      '<span class="twoslash-popup-docs-tag"><span class="twoslash-popup-docs-tag-name">@param</span><span class="twoslash-popup-docs-tag-value"><code>name</code>  the <code>name</code> to greet</span></span>',
    );
  });

  test("a Vue component is a language of Twoslash", async () => {
    const page = await html(
      block(
        "vue twoslash",
        '<script setup lang="ts">',
        "import { ref } from 'vue';",
        "const count = ref(0);",
        "//    ^?",
        "</script>",
        "",
        "<template>",
        '  <button @click="count++">{{ count }}</button>',
        "</template>",
      ),
    );
    expect(page).toContain('<span class="twoslash-popup-container nd-copy-ignore">');
    expect(page).toContain(
      '<code class="twoslash-popup-code"><span style="--shiki-dark:#f97583;--shiki-light:#d73a49">const </span>',
    );
    expect(page).toMatch(/count<\/span>.*Ref<\/span><span[^>]*>&lt;<\/span><span[^>]*>number/);
  });

  test("`// @showEmit` shows the JavaScript TypeScript emits", async () => {
    const page = await html(block("ts twoslash", "// @showEmit", "const a: string = 'a';"));
    expect(codeText(page)).toBe("const a = 'a';\nexport {};\n");
  });

  test("`// @showEmittedFile` shows another file that TypeScript emits", async () => {
    const page = await html(
      block(
        "ts twoslash",
        "// @showEmit",
        "// @showEmittedFile: index.d.ts",
        "export const a: string = 'a';",
      ),
    );
    expect(codeText(page)).toBe("export declare const a: string;\n");
  });

  test("a `tsx` block is checked as Vue JSX", async () => {
    const page = await html(
      block("tsx twoslash", 'const link = <a class="link" href="/">Home</a>;'),
    );
    expect(page).toMatch(/<button id="[^"]+" class="twoslash-hover"[^>]*>link<\/button>/);
  });

  test("a name of the template of a Vue block has its popup", async () => {
    const page = await html(
      block(
        "vue twoslash",
        '<script setup lang="ts">',
        "const count = 1;",
        "</script>",
        "",
        "<template>",
        "  <p>{{ count }}</p>",
        "</template>",
      ),
    );
    const buttons = [
      ...page.matchAll(/<button id="[^"]+" class="twoslash-hover"[^>]*>(\w+)<\/button>/g),
    ];
    expect(buttons.map(([, name]) => name)).toEqual(["count", "p", "count", "p"]);
  });

  test("the blocks of a page are files of their own", async () => {
    expect(
      await problems(
        ["# Page", "", block("ts twoslash", "const a = 1;"), block("ts twoslash", "a;")].join("\n"),
      ),
    ).toEqual(["E-CODE-BLOCK@page.md:7"]);
  });

  test("cuts, files and includes", async () => {
    const page = await html(
      [
        block("ts twoslash include setup", "const hidden = 1;", "// - keep", "const kept = 2;"),
        block("ts twoslash", "// @include: setup-keep", "// ---cut---", "hidden;"),
        block(
          "ts twoslash",
          "// @filename: a.ts",
          "export const a = 1;",
          "// @filename: b.ts",
          "import { a } from './a';",
          "a;",
        ),
      ].join("\n"),
    );
    const [, , second, third] = page.split("<pre ");
    expect(second).not.toContain("const hidden");
    expect(second).toMatch(/<button id="[^"]+" class="twoslash-hover"[^>]*>hidden<\/button>/);
    expect(third).toContain("@filename: b.ts");
  });
});

test("with Shiki as the highlighter, the types of a popup and the code blocks of its docs are in the languages Shiki loads for them", async () => {
  let shiki: HighlighterCore | undefined;
  const markdown: MarkdownOptions = {
    highlight: {
      transformers: [transformerTwoslash()],
      highlighter: ({ transformers }) =>
        createShikiHighlighter(
          async () => (shiki = await createHighlighter({ themes: [], langs: [] })),
          { transformers },
        ),
    },
  };
  const page = await html(
    block(
      "vue twoslash",
      '<script setup lang="ts">',
      "/**",
      " * Adds one.",
      " *",
      " * ```python",
      " * print(1)",
      " * ```",
      " *",
      " * ```not-a-language",
      " * a <b> c",
      " * ```",
      " */",
      "function add(value: number) { return value + 1; }",
      "add(1);",
      "</script>",
    ),
    { markdown },
  );
  expect(shiki!.getLoadedLanguages()).toEqual(expect.arrayContaining(["vue", "typescript"]));
  expect(page).toContain(
    '<code class="twoslash-popup-code"><span style="--shiki-light:#D73A49;--shiki-dark:#F97583">function</span>',
  );
  expect(page).toMatch(
    /<pre class="shiki [^"]*"[^>]*><code><span class="line"><span style="--shiki-light:#005CC5;--shiki-dark:#79B8FF">print/,
  );
  expect(page).toContain('<pre><code class="language-not-a-language">a &lt;b&gt; c\n</code></pre>');
});

describe("problems", () => {
  test("an error Twoslash doesn't expect fails at the line of its code block", async () => {
    expect(
      await problems(["# Page", "", block("ts twoslash", "const a: number = 'one';")].join("\n")),
    ).toEqual(["E-CODE-BLOCK@page.md:3"]);
  });

  test("a popup without `TwoslashPopups` among the components of the pages fails at the line of the code block", async () => {
    expect(
      await problems(["", block("ts twoslash", "const a = 1;", "const b = a;")].join("\n"), {
        components: undefined,
      }),
    ).toEqual(["E-UNKNOWN-COMPONENT@page.md:2"]);
  });

  test("a code block of an included file fails at its own line", async () => {
    const pages = mkdtempSync(path.join(tmp, "pages-"));
    writeFileSync(
      path.join(pages, "part.md"),
      ["Intro", "", block("ts twoslash", "const a: number = 'one';")].join("\n"),
    );
    expect(
      await problems("# Page\n\n<include>./part.md</include>\n", {
        dir: pages,
      }),
    ).toEqual(["E-CODE-BLOCK@part.md:3"]);
  });

  test("without `throws`, a block that fails shows its code without the notations", async () => {
    const page = await html(
      block("ts twoslash", "// @log: a note", "const a: number = 'one';", "//    ^?"),
      { twoslash: { throws: false } },
    );
    expect(page).not.toContain("twoslash lsp");
    const code = /<code[^>]*>([\s\S]*)<\/code>/.exec(page)![1]!;
    expect(code.replace(/<[^>]*>/g, "").trim()).toBe("const a: number = 'one';");
  });
});

describe("the cache of types", () => {
  test("the file system cache keeps a result by its code, its language and the options", async () => {
    const dir = path.join(tmp, "cache");
    const calls: string[] = [];
    const twoslasher: TwoslashFunction = (code, lang) => {
      calls.push(`${lang}:${code}`);
      return { code, nodes: [] };
    };
    const run = async (meta: string, compilerOptions?: { strict?: boolean }) => {
      const syntax = await syntaxOf({
        twoslasher,
        typesCache: twoslashFileCache({ dir }),
        twoslashOptions: { compilerOptions },
      });
      await compile(block(meta, "const a = 1;"), syntax);
    };
    await run("ts twoslash");
    await run("ts twoslash");
    expect(calls).toEqual(["ts:const a = 1;"]);
    await run("tsx twoslash");
    await run("ts twoslash", { strict: false });
    expect(calls).toEqual(["ts:const a = 1;", "tsx:const a = 1;", "ts:const a = 1;"]);
    expect(readdirSync(dir)).toHaveLength(3);
  });

  test("the file system cache doesn't read a result of other versions", () => {
    const dir = mkdtempSync(path.join(tmp, "versions-"));
    const code = "const a = 1;";
    const versions = getTwoslasherVersions(code, "ts");
    const stale = { code, nodes: [], meta: { extension: "js" } };
    const results = createCache<unknown>({ persistIn: dir });
    // as the cache kept it before it had versions, and from another version of TypeScript
    results.write(["ts", "{}", code], stale);
    results.write(["ts", "{}", code, versions[0], "typescript@7.0.0"], stale);
    expect(twoslashFileCache({ dir }).read(code, "ts", {})).toBeNull();

    results.write(["ts", "{}", code, ...versions], stale);
    expect(twoslashFileCache({ dir }).read(code, "ts", {})).toEqual(stale);
  });

  test("the result of a block with a Vue file is of the version of `@vue/content-mapper`", () => {
    const mapper = /^@vue\/content-mapper@4\.0\.0-alpha\.13$/;
    expect(getTwoslasherVersions("const a = 1;", "ts")).not.toContainEqual(
      expect.stringMatching(mapper),
    );
    expect(getTwoslasherVersions("<template />", "vue")).toContainEqual(
      expect.stringMatching(mapper),
    );
    expect(
      getTwoslasherVersions("// @filename: a.vue\n<template />\n// @filename: b.ts\n", "ts"),
    ).toContainEqual(expect.stringMatching(mapper));
  });

  test("the file system cache is in `node_modules/.vuesho/twoslash` of the root of the site", async () => {
    const root = mkdtempSync(path.join(tmp, "project-"));
    process.chdir(root);
    const typesCache = twoslashFileCache();
    process.chdir(fixtures);
    const syntax = await syntaxOf({ twoslasher: (code) => ({ code, nodes: [] }), typesCache });
    await compile(block("ts twoslash", "const a = 1;"), syntax);
    expect(readdirSync(path.join(root, "node_modules/.vuesho/twoslash"))).toEqual([
      expect.stringMatching(/^[0-9a-f]{16}\.json$/),
    ]);
  });

  test("a second build reads the types of the first from the file system cache", async () => {
    const dir = mkdtempSync(path.join(tmp, "build-"));
    const source = block(
      "ts twoslash",
      "const a = { b: 1 };",
      "a.b",
      "//^?",
      "// @errors: 2322",
      "const c: string = 1;",
    );
    const first = await html(source, { twoslash: { typesCache: twoslashFileCache({ dir }) } });
    expect(first).toContain("number");
    const second = await html(source, {
      twoslash: {
        typesCache: twoslashFileCache({ dir }),
        twoslasher: () => {
          throw new Error("the cache has the result");
        },
      },
    });
    expect(second).toBe(first);
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const third = await html(source, {
        twoslash: {
          typesCache: twoslashFileCache({ dir }),
          twoslasher: () => {
            throw new Error("the cache has the result");
          },
        },
      });
      expect(third).toBe(first);
    } finally {
      process.env.NODE_ENV = env;
    }
  });

  test("a cache is initialized once, reads the code it preprocesses, and gets each result once", async () => {
    const events: string[] = [];
    const syntax = await syntaxOf({
      twoslasher: (code) => {
        events.push(`run:${code}`);
        return { code, nodes: [] };
      },
      typesCache: {
        init: () => void events.push("init"),
        preprocess: (code) => code.replace("1", "2"),
        read: (code) => {
          events.push(`read:${code}`);
          return null;
        },
        write: (code) => void events.push(`write:${code}`),
      },
    });
    await compile(block("ts twoslash", "const a = 1;"), syntax);
    expect(events).toEqual(["init", "read:const a = 2;", "run:const a = 2;", "write:const a = 2;"]);
  });

  test("a result the cache has is read once", async () => {
    const reads: string[] = [];
    const syntax = await syntaxOf({
      twoslasher: () => {
        throw new Error("the cache has the result");
      },
      typesCache: {
        read: (code) => {
          reads.push(code);
          return { code, nodes: [] };
        },
        write: () => {
          throw new Error("the cache has the result");
        },
      },
    });
    await compile(block("ts twoslash", "const a = 1;"), syntax);
    await compile(`An edit of the prose\n\n${block("ts twoslash", "const a = 1;")}`, syntax);
    expect(reads).toEqual(["const a = 1;"]);
  });
});

test("a transformer keeps the result of a code block, which a page compiled again reads", async () => {
  const calls: string[] = [];
  const syntax = await syntaxOf({
    twoslasher: (code, lang) => {
      calls.push(`${lang}:${code}`);
      return { code, nodes: [] };
    },
  });
  await compile(block("ts twoslash", "const a = 1;"), syntax);
  await compile(`An edit of the prose\n\n${block("ts twoslash", "const a = 1;")}`, syntax);
  expect(calls).toEqual(["ts:const a = 1;"]);
  await compile(block("ts twoslash", "const a = 2;"), syntax);
  expect(calls).toEqual(["ts:const a = 1;", "ts:const a = 2;"]);
});

test("the error handler runs once for a block, which `_fd_prepare` and the render both reach", async () => {
  const handled: string[] = [];
  const syntax = await syntaxOf({
    twoslasher: () => {
      throw new Error("unexpected");
    },
    onTwoslashError: (_, code) => {
      handled.push(code);
      return code;
    },
  });
  await compile(
    block("ts twoslash", "const a = 1;") + block("ts twoslash", "const a = 1;"),
    syntax,
  );
  expect(handled).toEqual(["const a = 1;", "const a = 1;"]);
});

test("a `filter` that throws before the page renders fails the block, at its line", async () => {
  let calls = 0;
  const syntax = await syntaxOf({
    filter: () => {
      if (calls++ === 0) throw new Error("the filter fails");
      return true;
    },
  });
  await expect(
    compile(`# Page\n\n${block("ts twoslash", "const a = 1;")}`, syntax),
  ).rejects.toThrow(
    `[Vuesho] ${path.join(fixtures, "page.md")}:3:1: The code block fails to highlight: the filter fails (E-CODE-BLOCK)`,
  );
  expect(calls).toBe(1);
});

describe("options", () => {
  const typeOf = (...spans: string[]) =>
    `<div class="twoslash shiki fd-codeblock prose-no-margin"><code class="twoslash-popup-code">${spans.map((span) => `<span>${span}</span>`).join("")}</code></div>`;
  const greet = block(
    "ts twoslash",
    "/** Greets. */",
    "function greet(name: string) {}",
    "greet('a');",
  );
  const greetType = typeOf("function ", "greet", "(", "name", ": ", "string", ")", ": ", "void");
  const nameType = typeOf("name", ": ", "string");

  test("`explicitTrigger: false` runs on every code block, but one with `no-twoslash`", async () => {
    const page = await html(block("ts", "const a = 1;") + block("ts no-twoslash", "const b = 1;"), {
      twoslash: { explicitTrigger: false },
    });
    expect([...page.matchAll(/<pre class="([^"]*)"/g)].map(([, name]) => name)).toEqual([
      "shiki shiki-themes github-light github-dark twoslash lsp",
      "shiki shiki-themes github-light github-dark",
    ]);
    expect(popupsOf(page)).toEqual([typeOf("const ", "a", ": ", "1")]);
  });

  test("the docs of a name are in its popup, and `jsdoc: false` leaves them out", async () => {
    const docs = '<div class="prose prose-sm twoslash-popup-docs"><p>Greets.</p>\n</div>';
    expect(popupsOf(await html(greet))).toEqual([greetType + docs, nameType, greetType + docs]);
    expect(popupsOf(await html(greet, { twoslash: { jsdoc: false } }))).toEqual([
      greetType,
      nameType,
      greetType,
    ]);
  });

  test("`processHoverInfo` gives the type of a popup, over `defaultHoverInfoProcessor`", async () => {
    const page = await html(block("ts twoslash", "const a = 1;"), {
      twoslash: { processHoverInfo: (info) => `${defaultHoverInfoProcessor(info)} // checked` },
    });
    expect(popupsOf(page)).toEqual([typeOf("const ", "a", ": ", "1 ", "// checked")]);
  });

  test("`processHoverDocs` gives the Markdown of the docs of a popup", async () => {
    const page = await html(greet, {
      twoslash: { processHoverDocs: (docs) => `${docs}\n\nAlso **this**.` },
    });
    const docs =
      '<div class="prose prose-sm twoslash-popup-docs"><p>Greets.</p>\n<p>Also <strong>this</strong>.</p>\n</div>';
    expect(popupsOf(page)).toEqual([greetType + docs, nameType, greetType + docs]);
  });

  const icon = {
    type: "element" as const,
    tagName: "i",
    properties: { class: "own" },
    children: [],
  };

  test("`completionIcons` replace the icons of the completions, and `false` shows none", async () => {
    const source = block("ts twoslash", "// @noErrors", "console.lo", "//        ^|");
    const list = async (twoslash: TransformerTwoslashOptions) =>
      elementOf(await html(source, { twoslash }), /<ul class="twoslash-completion-list/);
    const item = (icon: string) =>
      `<ul class="twoslash-completion-list nd-copy-ignore"><li>${icon}<span><span class="twoslash-completions-matched">lo</span><span class="twoslash-completions-unmatched">g</span></span></li></ul>`;
    const method = (svg: string) =>
      `<span class="twoslash-completions-icon completions-method">${svg}</span>`;
    expect(await list({})).toBe(item(method("<svg/>")));
    expect(await list({ completionIcons: { method: icon } })).toBe(
      item(method('<i class="own"></i>')),
    );
    expect(await list({ completionIcons: false })).toBe(item(""));
    const svg = {
      type: "element" as const,
      tagName: "svg",
      properties: { viewBox: "0 0 24 24", strokeWidth: "2" },
      children: [
        {
          type: "element" as const,
          tagName: "path",
          properties: { fillRule: "evenodd", d: "M0 0" },
          children: [],
        },
      ],
    };
    expect(await html(source, { twoslash: { completionIcons: { method: svg } } })).toContain(
      '<span class="twoslash-completions-icon completions-method"><svg viewBox="0 0 24 24" stroke-width="2"><path fill-rule="evenodd" d="M0 0"></path></svg></span>',
    );
  });

  test("`customTagIcons` replace the icons of the notes, and `false` shows none", async () => {
    const source = block("ts twoslash", "// @log: a note", "const a = 1;");
    const note = async (twoslash: TransformerTwoslashOptions) =>
      elementOf(await html(source, { twoslash }), /<div class="twoslash-tag-line/);
    const line = (icon: string) =>
      `<div class="twoslash-tag-line twoslash-tag-log-line nd-copy-ignore">${icon}a note</div>`;
    const log = (svg: string) => `<span class="twoslash-tag-icon tag-log-icon">${svg}</span>`;
    expect(await note({})).toBe(line(log("<svg/>")));
    expect(await note({ customTagIcons: { log: icon } })).toBe(line(log('<i class="own"></i>')));
    expect(await note({ customTagIcons: false })).toBe(line(""));
  });
});
