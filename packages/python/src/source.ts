import { readFile } from "node:fs/promises";
import type { Element, Nodes, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import markdownIt from "markdown-it";
import type { AppShape, Context, SourceFile, StructuredData, TOCEntry } from "vuesho/config";
import { highlightCode } from "vuesho/highlight";
import {
  pageMarkdownSyntax,
  extractStructuredData,
  buildToc,
  type MarkdownOptions,
} from "vuesho/markdown";
import { buildPages, type PyModule, type PythonGroupBy, type PythonPageKind } from "./pages";

/** The key of what the plugin reads of a page on its data. A symbol key keeps it on the server. */
const pythonKey: unique symbol = Symbol("vuesho:python");

/** Markdown of a package rendered for a page: the tree of its body, its table of contents and its search data. */
export interface RenderedPage {
  tree: Root;
  /** The types and values that the components of the tree highlight, by their language and code. */
  highlighted: Record<string, Root>;
  toc: TOCEntry[];
  structuredData: StructuredData;
}

interface PythonPageData {
  title: string;
  [pythonKey]: {
    kind: PythonPageKind;
    /** Writes the Markdown of the page. */
    markdown: () => string;
    /** Renders the Markdown of the page. */
    render: (ctx: Context, page: AppShape["page"]) => Promise<RenderedPage>;
    /** The JSON that the page comes from, which a built server reads again. */
    file: string;
  };
}

/**
 * The code that a component of `ui/components` highlights with `InlineCode`, by its element: its type and its value, or
 * `None` for a function that returns nothing.
 */
function getInlineCode({ tagName, properties }: Element): string[] {
  const { type, value } = properties as { type?: string; value?: string };
  switch (tagName) {
    case "pyfunction":
      return [type!];
    case "pyattribute":
    case "pyparameter":
      return [type, value === undefined ? undefined : `= ${value}`].filter(
        (code) => code !== undefined,
      );
    case "pyfunctionreturn":
      return [type ?? "None"];
    default:
      return [];
  }
}

/** The elements of a tree, in the order of the tree. */
function* listElements(node: Nodes): Generator<Element> {
  if (node.type === "element") yield node;
  if ("children" in node) {
    for (const child of node.children) yield* listElements(child);
  }
}

/** `fromHtml()` gives each node its position in the HTML, which the browser doesn't need. */
function stripPositions<T extends Nodes>(node: T): T {
  delete node.position;
  if ("children" in node) {
    for (const child of node.children) stripPositions(child);
  }

  return node;
}

type PythonSourceConfig = { pageData: PythonPageData; metaData: Record<string, never> };

/** What the plugin reads of a page of a Python source: its Markdown, its kind and how it renders. */
export const getPythonPage = (page: {
  data: object;
}): PythonPageData[typeof pythonKey] | undefined =>
  (page.data as Partial<PythonPageData>)[pythonKey];

interface PythonOptions {
  /**
   * The JSON that `fumapy-generate` writes, as a path from the folder the site runs in. `staticSource()` reads it when
   * the site starts, and `dynamicSource()` again once its files are stale.
   */
  file: string;
  /**
   * Where the pages go: `module` puts them in a folder named after the package, and `none` at the root, where the
   * package is the index.
   * @defaultValue "module"
   */
  groupBy?: PythonGroupBy;
  /**
   * markdown-it plugins that the pages are parsed with, as `remarkPlugins` of `fumadocs-python`. The Markdown of the
   * config doesn't apply to the pages.
   */
  markdownItPlugins?: MarkdownOptions["markdownItPlugins"];
}

interface SourceOptions {
  /** The folder of the pages in the tree of files of the site. */
  baseDir?: string;
}

/** A source of the pages of a package that the build generates. */
interface StaticPythonSource {
  baseDir?: string;
  render: "static";
  files: () => Promise<SourceFile<PythonSourceConfig>[]>;
}

/** A source of the pages of a package that renders them on demand. */
interface DynamicPythonSource {
  baseDir?: string;
  staleTime?: number;
  files: () => Promise<SourceFile<PythonSourceConfig>[]>;
}

export interface Python {
  /** The pages of the package, read when the site starts, which the build generates. */
  staticSource: (options?: SourceOptions) => StaticPythonSource;
  /**
   * The pages of the package, read on the server, which render on demand. The file is read again once the pages are
   * stale, after `staleTime` or `revalidateLoader()`.
   */
  dynamicSource: (options?: SourceOptions & { staleTime?: number }) => DynamicPythonSource;
}

/**
 * Gives the API reference of a Python package as the pages of a source, which `pythonPlugin()` renders, from the JSON
 * that `fumapy-generate` writes. It reads nothing when it is called.
 */
export function createPython(options: PythonOptions): Python {
  // The generated Markdown writes HTML for its components, like `<Callout>`, and keeps docstrings as text.
  const md = markdownIt({ html: true, linkify: true }).use(pageMarkdownSyntax);
  for (const plugin of options.markdownItPlugins ?? []) {
    if (Array.isArray(plugin)) md.use(...plugin);
    else md.use(plugin);
  }

  async function render(ctx: Context, page: AppShape["page"]): Promise<RenderedPage> {
    const env = {};
    const tokens = md.parse(getPythonPage(page)!.markdown(), env);

    // markdown-it highlights synchronously, so the code blocks of the tokens are highlighted first, with the site's
    // highlighter, and `highlight` gives them.
    const blocks = new Map<string, string>();
    const renderAttributes = (attributes: Record<string, string>) =>
      Object.entries(attributes)
        .map(([name, value]) => ` ${name}="${md.utils.escapeHtml(value)}"`)
        .join("");
    for (const { type, info, content } of tokens) {
      if (type !== "fence") continue;

      const lang = md.utils.unescapeAll(info).trim().split(/\s+/)[0] ?? "";
      const { pre, code, html } = await highlightCode(content.replace(/\n$/, ""), {
        lang: lang || "plaintext",
      });
      const block = `<pre${renderAttributes(pre)}><code${renderAttributes(code)}>${html}</code></pre>`;
      blocks.set(`${lang}\n${content}`, block);
    }

    const options = {
      ...md.options,
      highlight: (content: string, lang: string) => blocks.get(`${lang}\n${content}`) ?? "",
    };
    const html = md.renderer.render(tokens, options, env);
    const tree = stripPositions(fromHtml(html, { fragment: true }));

    // The components highlight their types with the site's highlighter, here, so a page renders in the browser without
    // one, and the cards link the pages by their files, which resolve from the page, as in the source.
    const highlighted: Record<string, Root> = {};
    for (const element of listElements(tree)) {
      const { href } = element.properties;
      if (element.tagName === "card" && typeof href === "string" && href.startsWith(".")) {
        element.properties.href = ctx.getLoader().resolveHref(href, page);
      }

      for (const code of getInlineCode(element)) {
        const key = `python\n${code}`;
        if (key in highlighted) continue;

        const { pre, code: inner, html } = await highlightCode(code, { lang: "python" });
        const block = `<pre${renderAttributes(pre)}><code${renderAttributes(inner)}>${html}</code></pre>`;
        highlighted[key] = stripPositions(fromHtml(block, { fragment: true }));
      }
    }

    return {
      tree,
      highlighted,
      toc: buildToc(tokens),
      structuredData: extractStructuredData(tokens),
    };
  }

  const createFiles = (mod: PyModule): SourceFile<PythonSourceConfig>[] =>
    buildPages(mod, options.groupBy).map((page) => ({
      type: "page",
      path: page.path,
      data: {
        title: page.title,
        [pythonKey]: { kind: page.kind, markdown: page.markdown, render, file },
      },
    }));

  const { file } = options;

  return {
    staticSource({ baseDir } = {}) {
      return {
        baseDir,
        render: "static",
        files: async () => createFiles(JSON.parse(await readFile(file, "utf8")) as PyModule),
      };
    },
    dynamicSource({ baseDir, staleTime } = {}) {
      // A file that didn't change gives the same pages, so they don't compile again.
      let last: { json: string; files: SourceFile<PythonSourceConfig>[] } | undefined;

      return {
        baseDir,
        staleTime,
        async files() {
          const json = await readFile(file, "utf8");
          if (last?.json !== json)
            last = { json, files: createFiles(JSON.parse(json) as PyModule) };

          return last.files;
        },
      };
    },
  };
}
