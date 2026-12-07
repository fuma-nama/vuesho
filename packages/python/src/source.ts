import { readFile } from "node:fs/promises";
import type { Element, Nodes, Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import markdownIt from "markdown-it";
import { parseFragment } from "parse5";
import type { AppShape, Context, SourceFile, StructuredData, TOCEntry } from "vuesho/config";
import { highlightCode } from "vuesho/highlight";
import {
  pageMarkdownSyntax,
  extractStructuredData,
  buildToc,
  highlightCodeBlocks,
  type MarkdownOptions,
} from "vuesho/markdown";
import { buildPages, type PyModule, type PythonGroupBy, type PythonPageKind } from "./pages";

// The `data` of a page is sent to the browser as JSON, which leaves out a symbol key.
const pythonKey: unique symbol = Symbol("vuesho:python");

export interface RenderedPage {
  tree: Root;
  highlighted: Record<string, Root>;
  toc: TOCEntry[];
  structuredData: StructuredData;
}

interface PythonPageData {
  title: string;
  [pythonKey]: {
    kind: PythonPageKind;
    markdown: () => string;
    render: (ctx: Context, page: AppShape["page"]) => Promise<RenderedPage>;
    file: string;
  };
}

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

function* listElements(node: Nodes): Generator<Element> {
  if (node.type === "element") yield node;
  if ("children" in node) {
    for (const child of node.children) yield* listElements(child);
  }
}

const parseHtml = (html: string) =>
  fromParse5(parseFragment(html, { scriptingEnabled: false })) as Root;

type PythonSourceConfig = { pageData: PythonPageData; metaData: Record<string, never> };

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
  const md = markdownIt({ html: true, linkify: true }).use(pageMarkdownSyntax);
  for (const plugin of options.markdownItPlugins ?? []) {
    if (Array.isArray(plugin)) md.use(...plugin);
    else md.use(plugin);
  }

  async function render(ctx: Context, page: AppShape["page"]): Promise<RenderedPage> {
    const env = {};
    const tokens = md.parse(getPythonPage(page)!.markdown(), env);

    const highlight = await highlightCodeBlocks(md, tokens);
    const html = md.renderer.render(tokens, { ...md.options, highlight }, env);
    const tree = parseHtml(html);

    const highlighted: Record<string, Root> = {};
    const renderAttributes = (attributes: Record<string, string>) =>
      Object.entries(attributes)
        .map(([name, value]) => ` ${name}="${md.utils.escapeHtml(value)}"`)
        .join("");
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
        highlighted[key] = parseHtml(block);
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
      let last: { json: string; files: SourceFile<PythonSourceConfig>[] } | undefined;

      return {
        baseDir,
        staleTime,
        async files() {
          const json = await readFile(file, "utf8");
          if (last?.json !== json) {
            last = { json, files: createFiles(JSON.parse(json) as PyModule) };
          }

          return last.files;
        },
      };
    },
  };
}
