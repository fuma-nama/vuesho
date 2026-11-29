import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ShikiTransformer } from "@shikijs/types";
import { createHighlights } from "fumadocs-core/highlight/highlights";
import type { MarkdownIt } from "markdown-it";
import { createHighlighter, type HighlighterCore } from "shiki";
import { describe, expect, test } from "vitest";
import { formatAttributes, toHtml } from "../../src/highlight/highlighter";
import { highlightCode, type HighlightedCode, type Highlighter } from "../../src/highlight/index";
import { createSite } from "../../src/site/site";
import { createShikiHighlighter } from "../../src/highlight/shiki";

type ShikiHighlighterOptions = NonNullable<Parameters<typeof createShikiHighlighter>[1]>;
import { MarkdownError, type MarkdownOptions } from "../../src/markdown/compile";
import { npm } from "../../src/markdown/code-tabs";
import { buildPage, compilePage } from "@vuesho/testing/pages";
import { serve } from "@vuesho/testing/serve";

const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));
/** A page of the fixtures, with the components of its code blocks. */
const page = (source: string, options: MarkdownOptions) => ({
  source,
  dir: fixtures,
  components: path.join(fixtures, "code-components.ts"),
  options,
});

/** The HTML of a page of the fixtures as the server renders it, with the components of the harness. */
async function html(source: string, options: MarkdownOptions) {
  const result = await buildPage({ ...page(source, options), highlightedCode: true });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  return result.pages[0]!.html;
}

async function problems(source: string, options: MarkdownOptions) {
  try {
    await compilePage(page(source, options));
    return [];
  } catch (error) {
    if (!(error instanceof MarkdownError)) throw error;
    return error.diagnostics.map((item) => `${item.code}@${item.line}: ${item.message}`);
  }
}

/**
 * Renders a page on the server with the `pre` of the built-in components, whose code block reads the attributes the
 * compiler writes, beside the files it includes.
 */
async function rendered(source: string, files: Record<string, string> = {}) {
  const result = await buildPage({
    source,
    files,
    components: fileURLToPath(new URL("../../src/markdown/components.ts", import.meta.url)),
    highlightedCode: true,
  });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  return result.pages[0]!.html;
}

const block = (meta: string, ...lines: string[]) => ["```" + meta, ...lines, "```", ""].join("\n");

/** A transformer that adds a component to the code block, as Twoslash adds its popups. */
const badge: ShikiTransformer = {
  name: "test:badge",
  pre(pre) {
    pre.children.unshift({ type: "element", tagName: "Badge", properties: {}, children: [] });
  },
};

describe("the built-in highlighter", () => {
  test("a titled code block has the icon of its language, as `transformerIcon` of Fumadocs gives", async () => {
    const page = await html(block('ts title="a.ts"', "const a = 1;"), {});
    expect(page).toContain('title="a.ts"');
    expect(page).toMatch(/<pre[^>]* icon="&lt;svg viewBox=&quot;0 0 24 24&quot;&gt;/);
  });
});

test("the HTML of highlighted code: `raw` as it is, void elements of HTML, and the attributes of SVG", () => {
  expect(
    toHtml([
      {
        type: "element",
        tagName: "span",
        properties: { className: ["line", "x"], ariaLabel: "a", dataLine: 1, tabIndex: 0 },
        children: [
          { type: "text", value: "a<b&c>" },
          { type: "element", tagName: "br", properties: {}, children: [] },
          { type: "raw", value: "<i>raw</i>" },
          {
            type: "element",
            tagName: "svg",
            properties: { viewBox: "0 0 24 24", strokeWidth: "2" },
            children: [
              {
                type: "element",
                tagName: "path",
                properties: { fillRule: "evenodd", d: "M0 0" },
                children: [],
              },
            ],
          },
        ],
      },
    ]),
  ).toBe(
    '<span class="line x" aria-label="a" data-line="1" tabindex="0">a&lt;b&amp;c><br><i>raw</i><svg viewBox="0 0 24 24" stroke-width="2"><path fill-rule="evenodd" d="M0 0"></path></svg></span>',
  );
  expect(formatAttributes({ itemScope: true, acceptCharset: ["a", "b"], hidden: false })).toBe(
    ' itemscope accept-charset="a b"',
  );
});

describe("the meta and the notations of a code block", () => {
  test("`lineNumbers` shows line numbers, `lineNumbers=5` starts them at 5, and `noCopy` removes the copy button", async () => {
    const counter = (html: string) => /counter-set:([^;"]*)/.exec(html)?.[1] ?? null;
    const copy = '<span class="sr-only">Copy Text</span></button>';
    const plain = await rendered(block("ts", "a"));
    expect(counter(plain)).toBeNull();
    expect(plain).toContain(copy);
    expect(plain).not.toContain("data-line-numbers");
    const numbered = await rendered(block("ts lineNumbers", "a"));
    expect(counter(numbered)).toBe("line 0");
    expect(numbered).toContain(" data-line-numbers");
    const fromFive = await rendered(block("ts lineNumbers=5 noCopy", "a"));
    expect(counter(fromFive)).toBe("line 4");
    expect(fromFive).toContain(' data-line-numbers-start="5"');
    expect(fromFive).not.toContain("<button");
  });

  test("`[!code ++]` and `[!code --]` mark a line as added or removed, in a page and in a file it includes", async () => {
    const lines = ["const a = 1; // [!code ++]", "const b = 2; // [!code --]", "const c = 3;"];
    const diff = (html: string) =>
      [...html.matchAll(/<span class="(line[^"]*)"/g)].map((match) => match[1]);
    const marked = ["line diff add", "line diff remove", "line"];
    const page = await rendered(block("ts", ...lines));
    expect(diff(page)).toEqual(marked);
    const hasDiff = /<figure [^>]*class="[^"]* has-diff"/;
    expect(page).toMatch(hasDiff);
    expect(page).not.toContain("[!code");
    const included = await rendered("<include>./code.ts</include>\n", {
      "code.ts": `${lines.join("\n")}\n`,
    });
    expect(diff(included)).toEqual(marked);
    expect(included).toMatch(hasDiff);
    expect(included).not.toContain("[!code");
  });
});

describe("a component in a code block", () => {
  test("inside a line, the text of code around it is a string Vue renders as it is", async () => {
    const wrap: ShikiTransformer = {
      name: "test:wrap",
      span(span) {
        const [text] = span.children;
        if (text?.type !== "text" || !text.value.includes("{{")) return;
        span.children = [
          {
            type: "element",
            tagName: "Badge",
            properties: { tags: ["a", "b", "a"] },
            children: [text],
          },
        ];
      },
    };
    const page = await html(block("ts", "const tag = `<a>{{ }}`;", "tag;"), {
      highlight: { transformers: [wrap] },
    });
    expect(page).toContain(
      '<span data-c="Badge" tags="[&quot;a&quot;,&quot;b&quot;,&quot;a&quot;]">`&lt;a&gt;{{ }}`</span>',
    );
    expect(page).toMatch(/>const <\/span>/);
    // The line after the component's renders too.
    expect(page).toMatch(
      /<\/span><\/span>\n<span class="line"><span[^>]*>tag<\/span><span[^>]*>;<\/span><\/span><\/code>/,
    );
  });

  test("an SVG beside a component keeps the names of its attributes, as Twoslash's icons of completions have them", async () => {
    const icon: ShikiTransformer = {
      name: "test:icon",
      pre(pre) {
        pre.children.push(
          { type: "element", tagName: "Badge", properties: {}, children: [] },
          {
            type: "element",
            tagName: "svg",
            properties: { viewBox: "0 0 24 24", strokeWidth: "2" },
            children: [
              {
                type: "element",
                tagName: "path",
                properties: { fillRule: "evenodd", d: "M0 0" },
                children: [],
              },
            ],
          },
        );
      },
    };
    const page = await html(block("ts", "a;"), { highlight: { transformers: [icon] } });
    expect(page).toContain(
      '<svg viewBox="0 0 24 24" stroke-width="2"><path fill-rule="evenodd" d="M0 0"></path></svg>',
    );
  });
});

describe("a highlighter of the site", () => {
  test("is created once with the transformers of code blocks, and loads the languages of a page", async () => {
    const created: string[][] = [];
    const loaded: string[][] = [];
    const markdown: MarkdownOptions = {
      markdownItPlugins: [npm],
      highlight: {
        transformers: [badge],
        highlighter({ transformers }) {
          created.push(transformers.map((transformer) => transformer.name ?? ""));
          const highlights = createHighlights({ shikiTransformers: transformers });
          return {
            async loadLanguage(...langs) {
              loaded.push(langs);
            },
            codeToHast: (code, options) => highlights.codeToHast(code, options),
          } satisfies Highlighter;
        },
      },
    };
    const page = await html(
      [
        block('ts title="a.ts"', "const a = 1; // [!code highlight]"),
        block("npm", "npm i vuesho"),
        block(""),
      ].join("\n"),
      markdown,
    );
    expect(created).toHaveLength(1);
    // The languages load once, before the page renders. The tabs of `npm` are `bash` blocks, and a block without a
    // language is plain text.
    expect(loaded).toEqual([["ts", "bash", "plaintext"]]);
    expect(page).toContain('<span class="line highlighted">');
    expect(page).toContain('title="a.ts"');
    expect(page).toMatch(/<pre[^>]* icon="&lt;svg/);
    expect(page).toContain('<span data-c="Badge"></span>');
  });

  test("a hook `_fd_prepare` of a transformer runs before highlighting, and its languages are loaded", async () => {
    const order: string[] = [];
    const prepare: ShikiTransformer = {
      name: "test:prepare",
      async _fd_prepare(code, options) {
        order.push(`prepare ${options.lang} ${code}`);
        // The highlighter reads this, as Twoslash reads what it prepared.
        options.meta!._prepared = true;
        return ["python"];
      },
    };
    const page = await html(block("ts", "first") + block("js", "second"), {
      highlight: {
        transformers: [prepare],
        highlighter: ({ transformers }) => {
          const highlights = createHighlights({ shikiTransformers: transformers });
          return {
            async loadLanguage(...langs) {
              order.push(`load ${langs.join(" ")}`);
            },
            codeToHast(code, options) {
              order.push(`highlight ${code} ${String(options.meta?._prepared)}`);
              return highlights.codeToHast(code, options);
            },
          };
        },
      },
    });
    expect(order).toEqual([
      "prepare ts first",
      "prepare js second",
      "load ts js python",
      "highlight first true",
      "highlight second true",
    ]);
    expect(page).not.toContain("_prepared");
  });

  test("a hook that fails, or languages that fail to load, are a problem at the line of the code block", async () => {
    const failing: ShikiTransformer = {
      name: "test:failing",
      _fd_prepare: async (code) => {
        if (code === "bad") throw new Error("cannot prepare");
      },
    };
    const own = (loadLanguage?: Highlighter["loadLanguage"]): MarkdownOptions => ({
      highlight: {
        transformers: [failing],
        highlighter: ({ transformers }) => ({
          loadLanguage,
          codeToHast: createHighlights({ shikiTransformers: transformers }).codeToHast,
        }),
      },
    });
    expect(
      await problems(`# Title\n\n${block("ts", "good")}\n${block("ts", "bad")}`, own()),
    ).toEqual(["E-CODE-BLOCK@7: The code block fails to highlight: cannot prepare"]);
    const offline = own(async () => {
      throw new Error("offline");
    });
    expect(await problems(`# Title\n\n${block("ts", "good")}`, offline)).toEqual([
      "E-CODE-BLOCK@3: The code block fails to highlight: the languages of the code blocks (ts) fail to load: offline",
    ]);
  });

  test("a transformer that fails is a problem at the line of the code block", async () => {
    const failing: ShikiTransformer = {
      name: "test:failing",
      code() {
        throw new Error("cannot transform");
      },
    };
    expect(
      await problems(`# Title\n\n${block("ts", "a")}`, { highlight: { transformers: [failing] } }),
    ).toEqual(["E-CODE-BLOCK@3: The code block fails to highlight: cannot transform"]);
    const highlighter = createHighlights({ shikiTransformers: [failing] });
    await expect(highlightCode("a", { lang: "ts", highlighter })).rejects.toThrow(
      "cannot transform",
    );
    const text = await highlightCode("a < b", { lang: "unknown" });
    expect(text.html).toBe(
      '<span class="line"><span style="--shiki-dark:#e1e4e8;--shiki-light:#24292e">a &lt; b</span></span>',
    );
  });
});

test("`highlightCode()` on the server of a site highlights with the site's highlighter, made once per start, in development too", async () => {
  const mark = (name: string): ShikiTransformer => ({
    name,
    pre(node) {
      node.properties[`data-${name}`] = "";
    },
  });
  let created = 0;
  let extended = 0;
  const site = createSite({ files: [] })
    .plugins({
      name: "highlighted",
      markdown() {
        extended++;
        return { highlight: { transformers: [mark("plugin")] } };
      },
      routes({ createApi }) {
        createApi({
          path: "/api/code",
          GET: async () => Response.json(await highlightCode("const a = 1;", { lang: "ts" })),
        });
      },
    })
    .config({
      markdown: {
        highlight: {
          transformers: [mark("site")],
          highlighter({ transformers }) {
            created++;
            return createHighlights({ shikiTransformers: transformers });
          },
        },
      },
    });
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    const get = serve(site);
    for (let i = 0; i < 2; i++) {
      const code = (await (await get("/api/code")).json()) as HighlightedCode;
      // The transformers of the plugins go before the site's own.
      expect(Object.keys(code.pre).filter((key) => key.startsWith("data-"))).toEqual([
        "data-plugin",
        "data-site",
      ]);
    }
  } finally {
    process.env.NODE_ENV = env;
  }
  // `markdown` of a plugin is called once.
  expect({ created, extended }).toEqual({ created: 1, extended: 1 });
});

describe("Shiki", () => {
  /** Options of a page highlighted by Shiki, which each test creates, with how often and what it created. */
  function shikiOf(
    transformers: ShikiTransformer[] = [],
    options: Partial<ShikiHighlighterOptions> = {},
  ) {
    const created = { calls: 0, shiki: undefined as HighlighterCore | undefined };
    const markdown: MarkdownOptions = {
      highlight: {
        transformers,
        highlighter: ({ transformers }) =>
          createShikiHighlighter(
            async () => {
              created.calls++;
              return (created.shiki = await createHighlighter({ themes: [], langs: [] }));
            },
            { ...options, transformers },
          ),
      },
    };
    return { markdown, created };
  }

  test("is created once, and again after a creation that failed", async () => {
    let attempts = 0;
    const highlighter = createShikiHighlighter(async () => {
      if (++attempts === 1) throw new Error("offline");
      return createHighlighter({ themes: [], langs: [] });
    });
    await expect(highlighter.loadLanguage("ts")).rejects.toThrow("offline");
    await highlighter.loadLanguage("ts", "python");
    await highlighter.loadLanguage("rust");
    expect(attempts).toBe(2);
  });

  test("loads the languages and the code themes of a page on demand, once", async () => {
    const { markdown, created } = shikiOf([badge]);
    const page = await html(
      [
        block('ts title="a.ts"', "const a = 1; // [!code highlight]"),
        block("python", "print(1)"),
        block("not-a-language", "a <b> c"),
        block("", "plain"),
      ].join("\n"),
      markdown,
    );
    expect(created.calls).toBe(1);
    const { shiki } = created;
    expect(shiki!.getLoadedLanguages()).toEqual(expect.arrayContaining(["typescript", "python"]));
    expect(shiki!.getLoadedLanguages()).not.toContain("rust");
    expect(shiki!.getLoadedThemes()).toEqual(["github-light", "github-dark"]);
    expect(page).toMatch(/<pre class="shiki shiki-themes github-light github-dark"/);
    expect(page).toContain("--shiki-light:#D73A49;--shiki-dark:#F97583");
    expect(page).toContain('<span class="line highlighted">');
    expect(page).not.toContain("[!code highlight]");
    expect(page).toContain('title="a.ts"');
    expect(page).toMatch(/<pre[^>]* icon="&lt;svg/);
    expect(page).toContain('<span data-c="Badge"></span>');
    expect(page).toContain("<span>a &lt;b> c</span>");
    expect(page).toContain(">plain<");
  });

  test("highlights inline code with a language, which it loads on demand, and one it doesn't have as text", async () => {
    const { markdown, created } = shikiOf();
    const page = await html(
      "Run `fn main(){:rust}`, `a <b>{:not-a-language}` or `plain`.\n",
      markdown,
    );
    expect(created.shiki!.getLoadedLanguages()).toContain("rust");
    expect(page).toMatch(
      /<code class="shiki"><span style="--shiki-light:#D73A49;--shiki-dark:#F97583">fn<\/span>/,
    );
    expect(page).toContain('<code class="shiki"><span>a &lt;b&gt;</span></code>');
    expect(page).toContain("<code>plain</code>");
  });

  test("highlights with the code themes of its options", async () => {
    const { markdown, created } = shikiOf([], { themes: { light: "min-light", dark: "nord" } });
    const page = await html(block("ts", "const a = 1;"), markdown);
    expect(created.shiki!.getLoadedThemes()).toEqual(["min-light", "nord"]);
    expect(page).toMatch(/<pre class="shiki shiki-themes min-light nord"/);
    expect(page).not.toContain("github");
  });
});

describe("inline code with a language", () => {
  test("`code{:lang}` is highlighted inline by the built-in highlighter, as Fumadocs' `rehype-code` writes it", async () => {
    const page = await html("Write `const a = 1{:ts}`, `b{:nope}`, `c` or `d{:}`.\n", {});
    expect(page).toContain(
      '<code class="shiki"><span style="--shiki-dark:#f97583;--shiki-light:#d73a49">const </span>',
    );
    expect(page).toContain(
      '<code class="shiki"><span style="--shiki-dark:#e1e4e8;--shiki-light:#24292e">b</span></code>',
    );
    expect(page).toContain("<code>c</code> or <code>d{:}</code>");
  });

  test("a token of inline code with a language in its `info`, from a plugin, is highlighted with the transformers", async () => {
    const order: string[] = [];
    const typed = (md: MarkdownIt) =>
      md.core.ruler.push("typed", (state) => {
        for (const token of state.tokens) {
          for (const child of token.children ?? []) {
            if (child.type === "code_inline") child.info = "ts";
          }
        }
      });
    const page = await html("Text `let a`.\n", {
      markdownItPlugins: [typed],
      highlight: {
        transformers: [
          {
            name: "test:inline",
            _fd_prepare: (code, options) => void order.push(`${options.structure} ${code}`),
          },
        ],
      },
    });
    expect(order).toEqual(["inline let a"]);
    expect(page).toContain('<code class="shiki"><span style=');
  });

  test("a transformer that fails on inline code is a problem at its line, the line of its row in a table", async () => {
    const failing: ShikiTransformer = {
      name: "test:failing",
      _fd_prepare: (_, options) => {
        if (options.structure === "inline") throw new Error("not inline");
      },
    };
    expect(
      await problems("# Title\n\nA `x{:ts}`.\n\n| a |\n| - |\n| `y{:ts}` |\n", {
        highlight: { transformers: [failing] },
      }),
    ).toEqual([
      "E-INLINE-CODE@3: The inline code fails to highlight: not inline",
      "E-INLINE-CODE@7: The inline code fails to highlight: not inline",
    ]);
  });
});

describe("the dynamic code block", () => {
  test("highlights at runtime with Shiki, which it loads with the first language", async () => {
    let created = 0;
    const highlighter = createShikiHighlighter(() => {
      created++;
      return createHighlighter({ themes: [], langs: [] });
    });
    await Promise.all([highlighter.loadLanguage("ts"), highlighter.loadLanguage("vue")]);
    const root = highlighter.codeToHast("const a = 1;", { lang: "ts" });
    expect(created).toBe(1);
    expect(JSON.stringify(root)).toContain("--shiki-light");
  });
});
