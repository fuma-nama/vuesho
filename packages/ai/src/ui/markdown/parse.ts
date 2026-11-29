// `footnote.d.ts` declares an ambient module, which an import can't load, so it is referenced instead. The UI ships as
// source, so a site that type-checks it reads the declaration too.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./footnote.d.ts" />
import { gfm } from "vuesho/markdown/gfm";
import type { MarkdownIt, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import { createMarkdownRenderer } from "vuesho/ui/markdown";

const listItem = /^(?:[-*+]|\d{1,9}[.)])\s/;

/** top-level blocks split at blank lines, a block continues through code fences, indented lines and list items */
export function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let block = "";
  let fence: string | undefined;
  let blank = false;
  let inList = false;

  for (const line of text.split("\n")) {
    if (fence) {
      block += `\n${line}`;
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = undefined;
      continue;
    }

    if (line.trim().length === 0) {
      blank = true;
      continue;
    }

    const indented = /^\s/.test(line);
    if (block.length === 0) {
      block = line;
    } else if (blank && !indented && !(inList && listItem.test(line))) {
      blocks.push(block);
      block = line;
    } else {
      block += blank ? `\n\n${line}` : `\n${line}`;
    }

    if (!indented) inList = listItem.test(line);
    blank = false;
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
  }

  if (block.length > 0) blocks.push(block);
  return blocks;
}

/** GFM has no inline note, `^[text]`. */
const noInlineNotes = (md: MarkdownIt) => void md.inline.ruler.disable("footnote_inline");

/** Wraps each word of the text and of inline code in a span that fades in, as the source animates a streamed answer. */
function fadingWords(md: MarkdownIt) {
  md.core.ruler.push("fading_words", (state) => {
    for (const inline of state.tokens) {
      if (inline.type !== "inline" || !inline.children) continue;
      const out: Token[] = [];
      const words = (content: string) => {
        for (const word of content.split(/(?=\s)/)) {
          if (word.length === 0) continue;
          const open = new state.Token("span_open", "span", 1);
          open.attrSet("class", "motion-safe:animate-fd-fade-in");
          const text = new state.Token("text", "", 0);
          text.content = word;
          out.push(open, text, new state.Token("span_close", "span", -1));
        }
      };
      for (const token of inline.children) {
        if (token.type === "text") words(token.content);
        else if (token.type === "code_inline") {
          out.push(new state.Token("code_open", "code", 1));
          words(token.content);
          out.push(new state.Token("code_close", "code", -1));
        } else out.push(token);
      }
      inline.children = out;
    }
  });
}

/**
 * The source parses answers with remark-gfm. markdown-it parses GFM with `linkify`, the rules of Vuesho's pages for task
 * lists and links after `www.`, and footnotes. HTML stays text, as markdown-it's default `html: false` gives it, since
 * an answer isn't trusted. While an answer streams, its words fade in.
 */
export const renderers = {
  plain: createMarkdownRenderer({ markdownItPlugins: [footnote, noInlineNotes, gfm] }),
  streamed: createMarkdownRenderer({
    markdownItPlugins: [footnote, noInlineNotes, gfm, fadingWords],
  }),
};
