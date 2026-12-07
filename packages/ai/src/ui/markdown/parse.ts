// `footnote.d.ts` declares an ambient module, which an import can't load, so it is referenced instead. The UI ships as
// source, so a site that type-checks it reads the declaration too.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./footnote.d.ts" />
import { gfm } from "vuesho/markdown/gfm";
import type { MarkdownIt, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import { createMarkdownRenderer } from "vuesho/ui/markdown";

const listItem = /^(?:[-*+]|\d{1,9}[.)])\s/;

export function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let block = "";
  let fence: string | undefined;
  let afterBlankLine = false;
  let inList = false;

  for (const line of text.split("\n")) {
    if (fence) {
      block += `\n${line}`;
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = undefined;
      continue;
    }

    if (line.trim().length === 0) {
      afterBlankLine = true;
      continue;
    }

    const indented = /^\s/.test(line);
    const continuesList = inList && listItem.test(line);
    if (block.length === 0) {
      block = line;
    } else if (afterBlankLine && !indented && !continuesList) {
      blocks.push(block);
      block = line;
    } else {
      block += afterBlankLine ? `\n\n${line}` : `\n${line}`;
    }

    if (!indented) inList = listItem.test(line);
    afterBlankLine = false;
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
  }

  if (block.length > 0) blocks.push(block);
  return blocks;
}

const noInlineNotes = (md: MarkdownIt) => void md.inline.ruler.disable("footnote_inline");

function fadingWords(md: MarkdownIt) {
  md.core.ruler.push("fading_words", (state) => {
    for (const inline of state.tokens) {
      if (inline.type !== "inline" || !inline.children) continue;
      const children: Token[] = [];
      const pushFadingWords = (content: string) => {
        for (const word of content.split(/(?=\s)/)) {
          if (word.length === 0) continue;
          const open = new state.Token("span_open", "span", 1);
          open.attrSet("class", "motion-safe:animate-fd-fade-in");
          const text = new state.Token("text", "", 0);
          text.content = word;
          children.push(open, text, new state.Token("span_close", "span", -1));
        }
      };
      for (const token of inline.children) {
        if (token.type === "text") pushFadingWords(token.content);
        else if (token.type === "code_inline") {
          children.push(new state.Token("code_open", "code", 1));
          pushFadingWords(token.content);
          children.push(new state.Token("code_close", "code", -1));
        } else children.push(token);
      }
      inline.children = children;
    }
  });
}

export const renderers = {
  plain: createMarkdownRenderer({ markdownItPlugins: [footnote, noInlineNotes, gfm] }),
  streamed: createMarkdownRenderer({
    markdownItPlugins: [footnote, noInlineNotes, gfm, fadingWords],
  }),
};
