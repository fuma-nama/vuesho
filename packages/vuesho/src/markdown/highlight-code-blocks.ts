import { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins/rehype-code.core";
import type { Element } from "hast";
import type { MarkdownIt, Token } from "markdown-it";
import { toHtml, type HighlightCodeOptions, type Highlighter } from "../highlight/highlighter";
import { parseInfo } from "./code";

const toKey = (code: string, lang: string, meta: string) => `${lang}\n${meta}\n${code}`;

/**
 * Highlights the code blocks of a document that a package renders with its own markdown-it, as the code blocks of a
 * page are: with the meta of their info, like `title="app.ts"`, and the transformers of the site, whose `_fd_prepare`
 * hooks run first. markdown-it highlights synchronously, so this runs before `md.renderer.render()`, which takes the
 * function it gives as its `highlight` option.
 *
 * @param options.highlighter A highlighter instead of the site's, like that of `createHighlights()` of
 *   `vuesho/highlight`, which runs no `_fd_prepare` hook.
 */
export async function highlightCodeBlocks(
  md: MarkdownIt,
  tokens: readonly Token[],
  options: { highlighter?: Highlighter } = {},
): Promise<(code: string, lang: string, meta: string) => string> {
  const { parseMetaString } = rehypeCodeDefaultOptions();
  const blocks: { key: string; code: string; options: HighlightCodeOptions }[] = [];
  for (const token of tokens) {
    if (token.type !== "fence") continue;

    const { lang, meta } = parseInfo(md.utils.unescapeAll(token.info));
    const code = token.content.replace(/\n$/, "");
    blocks.push({
      key: toKey(token.content, lang, meta),
      code,
      options: {
        lang: lang || "plaintext",
        structure: "classic",
        meta: {
          __raw: meta,
          ...parseMetaString?.(meta, undefined as never, undefined as never),
          _position: blocks.length,
        },
      },
    });
  }

  const html = new Map<string, string>();
  if (blocks.length > 0) {
    const { highlighter, transformers } = options.highlighter
      ? { highlighter: options.highlighter, transformers: [] }
      : await (await import("./site-code-blocks")).getSiteCodeBlocks();

    // The hooks start in the order of the code blocks, as their protocol requires.
    const langs = new Set<string>();
    const tasks: Promise<void>[] = [];
    for (const block of blocks) {
      langs.add(block.options.lang);
      for (const transformer of transformers) {
        tasks.push(
          (async () => {
            for (const lang of (await transformer._fd_prepare?.(block.code, block.options)) ?? []) {
              langs.add(lang);
            }
          })(),
        );
      }
    }
    await Promise.all(tasks);
    await highlighter.loadLanguage?.(...langs);

    for (const block of blocks) {
      const root = highlighter.codeToHast(block.code, block.options);
      html.set(
        block.key,
        toHtml(root.children.filter((node): node is Element => node.type === "element")),
      );
    }
  }

  return (code, lang, meta) => html.get(toKey(code, lang, meta)) ?? "";
}
