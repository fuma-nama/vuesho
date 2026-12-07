/**
 * The parts of the Markdown of pages for plugins and packages: the plugins of syntax, like `mermaidPlugin()`, what a
 * plugin of markdown-it in `markdownItPlugins` uses, and, for a package that renders Markdown with its own markdown-it,
 * `pageMarkdownSyntax`, `highlightCodeBlocks()`, `buildToc()` and `extractStructuredData()`.
 *
 * @module
 */
// An ambient declaration can't be imported, so it is referenced, for every program that checks this module.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./markdown-it-footnote.d.ts" />
import type { MarkdownIt, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import type { StructuredData } from "../site/types";
import { inlineCodeLanguage } from "./code";
import { gfm } from "./gfm";
import { readHeading, headings, tocMarkers, toText, toTextParts } from "./headings";

export type { MarkdownOptions } from "./compile";
export { diagnose, importBinding, getStructuredData, type MarkdownEnv } from "./env";
export { replaceElements, readTagAttributes, createVueElement } from "./vue-elements";
export { parseFrontmatter } from "./syntax";
export { numberInToc, buildToc } from "./headings";
export { blockId } from "./block-id";
export { highlightCodeBlocks } from "./highlight-code-blocks";
export { generateCodeBlockTabs, type CodeBlockTabsOptions, type NpmOptions } from "./code-tabs";
export {
  admonitionsPlugin,
  codeTabsPlugin,
  filesPlugin,
  mermaidPlugin,
  npmPlugin,
  stepsPlugin,
} from "./plugins";

/**
 * The rules of the compiler that a package needs to render the Markdown of a page with its own markdown-it, like the
 * chapters of a book: the ids of headings, with `[#id]`, `[!toc]` and `[toc]`, the language that ends inline code, like
 * `` `code{:js}` ``, which it leaves out, the footnotes, which markdown-it's plugin of footnotes writes, and the task
 * lists and the links after `www.` of GFM, which need `linkify`.
 */
export function pageMarkdownSyntax(md: MarkdownIt): void {
  md.use(footnote).use(gfm).use(headings).use(tocMarkers).use(inlineCodeLanguage);
}

/**
 * The search data of Markdown that a package renders with its own markdown-it, as `remark-structure` of Fumadocs gives
 * `file.data.structuredData`: each heading, and the text of each paragraph under the heading before it. The text is that
 * of the tokens, so the syntax of a plugin, like a wikilink, gives what it renders.
 */
export function extractStructuredData(tokens: readonly Token[]): StructuredData {
  const data: StructuredData = { headings: [], contents: [] };
  let heading: string | undefined;
  /** The text of the inline token after the token at `index`. */
  const readContent = (index: number) => {
    const inline = tokens[index + 1];
    return inline?.type === "inline" ? toText(toTextParts(inline.children ?? [])) : "";
  };

  for (const [index, token] of tokens.entries()) {
    const own = token.type === "heading_open" ? readHeading(token) : undefined;

    if (own) {
      heading = own.id;
      if (own.toc !== "only") data.headings.push({ id: own.id, content: readContent(index) });
    } else if (token.type === "paragraph_open") {
      const content = readContent(index);
      if (content) data.contents.push(heading === undefined ? { content } : { heading, content });
    }
  }

  return data;
}
