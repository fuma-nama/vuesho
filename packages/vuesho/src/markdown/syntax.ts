import markdownIt, { type StateBlock, type Token } from "markdown-it";
import { parse } from "yaml";
import { isVoid } from "../vue-template";
import { footnotes } from "./footnotes";
import { gfm } from "./gfm";
import {
  getBlockStart,
  diagnoseAt,
  findOffset,
  findSources,
  type ContentSpan,
  type PageEnv,
  type Source,
} from "./env";
import { readTag, type Attribute, type ElementMeta, type Tag } from "./vue-elements";

const FRONTMATTER = /^﻿?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** Splits Markdown into the data of its YAML frontmatter and the content after it. */
export function parseFrontmatter(source: string): { data: Record<string, unknown>; body: string } {
  const match = FRONTMATTER.exec(source);
  if (!match) return { data: {}, body: source };
  const data: unknown = parse(match[1] ?? "");

  return {
    data: typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {},
    body: source.slice(match[0].length),
  };
}

export const parseLang = (attrs: string) => /\blang=["']?([\w-]+)/.exec(attrs)?.[1];

export function readSfcBlock(token: Token, source: Source) {
  if (token.type !== "html_block" || token.level !== 0 || !token.map) return;
  const match = /^\s*<(script|style)\b([^>]*)>([\s\S]*)<\/\1>\s*$/i.exec(token.content);
  if (!match) return;
  const [, name, attrs, content] = match as unknown as [string, string, string, string];
  let kind: "setup" | "script" | "style" = "script";

  if (name.toLowerCase() === "style") kind = "style";
  else if (/\bsetup\b/.test(attrs)) kind = "setup";

  const raw = token.content.trim();
  const offset = source.starts[token.map[0]]!;

  return {
    block: { kind, attrs, content, raw },
    offset,
    contentOffset: offset + raw.indexOf(">") + 1,
  };
}

export type SfcBlock = NonNullable<ReturnType<typeof readSfcBlock>>["block"];

const NAME = /[A-Za-z][\w\-.:]*/y;
const SPACE = /\s/;
// Vue's attribute names take any character but these, like `#slot`, `@click.stop` or `:[key]`.
const NAME_END = /[\s"'=>/<]/;

function scanTag(src: string, pos: number, max: number): Tag | null {
  if (src.charCodeAt(pos) !== 0x3c) return null;

  if (src.startsWith("<!--", pos)) {
    const end = src.indexOf("-->", pos + 4);
    if (end < 0 || end + 3 > max) return null;
    return {
      kind: "comment",
      name: "",
      end: end + 3,
      raw: src.slice(pos, end + 3),
      attributes: [],
    };
  }

  let p = pos + 1;
  const closing = src.charCodeAt(p) === 0x2f;
  if (closing) p++;
  NAME.lastIndex = p;

  const name = NAME.exec(src)?.[0];
  if (!name || p + name.length > max) return null;
  p += name.length;

  if (closing) {
    while (p < max && SPACE.test(src[p]!)) p++;
    return src[p] === ">"
      ? { kind: "close", name, end: p + 1, raw: src.slice(pos, p + 1), attributes: [] }
      : null;
  }
  // `<3`, `<-` and `<https://…>` are not tags.
  if (p < max && !SPACE.test(src[p]!) && src[p] !== ">" && !src.startsWith("/>", p)) return null;
  const attributes: Attribute[] = [];

  for (;;) {
    while (p < max && SPACE.test(src[p]!)) p++;
    if (p >= max) return null;

    if (src[p] === ">") {
      const kind = isVoid(name) ? "self" : "open";
      return { kind, name, end: p + 1, raw: src.slice(pos, p + 1), attributes };
    }

    if (src[p] === "/") {
      if (src[p + 1] === ">")
        return { kind: "self", name, end: p + 2, raw: src.slice(pos, p + 2), attributes };

      p++;
      continue;
    }

    const start = p;

    while (p < max && !NAME_END.test(src[p]!)) p++;
    if (p === start) return null;
    const attribute: Attribute = { name: src.slice(start, p), value: null };
    attributes.push(attribute);

    let q = p;
    while (q < max && SPACE.test(src[q]!)) q++;
    if (src[q] !== "=") continue;
    q++;
    while (q < max && SPACE.test(src[q]!)) q++;

    const quote = src[q];
    if (quote === '"' || quote === "'") {
      const end = src.indexOf(quote, q + 1);
      if (end < 0 || end >= max) return null;
      attribute.value = src.slice(q + 1, end);
      p = end + 1;
    } else {
      const from = q;

      while (q < max && !/[\s>]/.test(src[q]!)) q++;
      attribute.value = src.slice(from, q);
      p = q;
    }
  }
}

type Scanned = Tag & { line: number; start: number };

function scanTagLine(state: StateBlock, line: number, endLine: number) {
  const { src } = state;
  let pos = state.bMarks[line]! + state.tShift[line]!;
  const max = state.eMarks[endLine - 1] ?? src.length;
  if (src.charCodeAt(pos) !== 0x3c) return null;
  const tags: Scanned[] = [];
  let current = line;

  for (;;) {
    while (pos < state.eMarks[current]! && (src[pos] === " " || src[pos] === "\t")) pos++;
    if (pos >= state.eMarks[current]!) break;
    const tag = scanTag(src, pos, max);
    if (!tag) return null;
    tags.push({ ...tag, line: current, start: pos });
    pos = tag.end;
    while (pos > state.eMarks[current]! && current < endLine - 1) current++;
  }

  // A line of only comments is an HTML block.
  return tags.every((tag) => tag.kind === "comment") ? null : { tags, endLine: current };
}

function pushTag(state: StateBlock, tag: Scanned, nesting: -1 | 0 | 1) {
  let type = "vue_tag";

  if (nesting === 1) type = "vue_open";
  else if (nesting === -1) type = "vue_close";

  const token = state.push(type, "", nesting);
  // A tag over several lines is read again without the markers of its containers, like the `>` of a quote.
  let { raw, attributes } = tag;
  if (raw.includes("\n")) {
    raw = "";

    for (let line = tag.line; state.bMarks[line]! < tag.end; line++) {
      const from = line === tag.line ? tag.start : state.bMarks[line]! + state.tShift[line]!;
      raw += (raw ? "\n" : "") + state.src.slice(from, Math.min(tag.end, state.eMarks[line]!));
    }

    attributes = scanTag(raw, 0, raw.length)?.attributes ?? attributes;
  }

  Object.assign(token, {
    content: raw,
    info: tag.name,
    map: [tag.line, tag.line + 1],
    block: true,
  });

  token.meta = { kind: tag.kind, start: tag.start, end: tag.end, attributes } satisfies ElementMeta;
}

const FENCE = /^(`{3,}|~{3,})/;

/**
 * Tokenizes the content of an element with markdown-it's own rules, as deep as its least indented line, so the content
 * can be indented freely and still hold an indented code block.
 */
function tokenizeContent(state: StateBlock, from: number, to: number) {
  if (from >= to) return;
  const saved = {
    blkIndent: state.blkIndent,
    lineMax: state.lineMax,
    parentType: state.parentType,
  };

  let indent = Infinity;

  for (let line = from; line < to; line++)
    if (!state.isEmpty(line)) indent = Math.min(indent, state.sCount[line]!);

  if (indent !== Infinity && indent > state.blkIndent) state.blkIndent = indent;
  state.lineMax = to;
  state.parentType = "vue_element" as never;
  state.md.block.tokenize(state, from, to);
  Object.assign(state, saved);
}

const RAW_BLOCKS: [RegExp, RegExp][] = [
  [/^<(script|pre|style|textarea)(?=(\s|>|$))/i, /<\/(script|pre|style|textarea)>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<![A-Z]/, />/],
  [/^<!\[CDATA\[/, /\]\]>/],
];

/** Whether inline content is only elements, which MDX reads as a flow of blocks rather than a paragraph. */
export function isFlow(children: readonly Token[]): boolean {
  let depth = 0;
  let element = false;

  for (const child of children) {
    const tag = readTag(child);
    if (tag?.kind === "open") depth++;
    else if (tag?.kind === "close") depth--;

    if (tag) element = true;
    else if (
      depth === 0 &&
      child.type !== "softbreak" &&
      !(child.type === "text" && !child.content.trim())
    )
      return false;
  }

  return element && depth === 0;
}

export const isFlowParagraph = (open: Token | undefined) =>
  (open?.meta as { flow?: true } | null | undefined)?.flow === true;

export function createSyntaxParser() {
  // `xhtmlOut` writes `/>` for void elements, which a component may replace.
  const md = markdownIt({ html: true, linkify: true, xhtmlOut: true }).use(gfm);

  md.core.ruler.after("normalize", "vue_source", (state) => {
    const env = state.env as PageEnv;
    env.source = { file: env.file, text: state.src, starts: [] };
  });

  // The paragraph of a flow of elements is hidden, as MDX reads it as elements rather than a paragraph.
  md.core.ruler.push("vue_flows", (state) => {
    const { tokens } = state;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.type !== "paragraph_open" || !isFlow(tokens[i + 1]?.children ?? [])) continue;
      token.hidden = true;
      tokens[i + 2]!.hidden = true;
      token.meta = { ...token.meta, flow: true };
    }
  });

  // The contents that markdown-it doesn't place are placed: a cell's at the line of its row, which markdown-it gives the
  // row only, and an ATX heading's after its `#`s, which markdown-it leaves out of it.
  md.core.ruler.push("vue_content_places", (state) => {
    const sources = findSources(state.tokens, state.env as PageEnv);
    let row: Token | undefined;

    for (const [i, token] of state.tokens.entries()) {
      if (token.type === "tr_open") {
        row = token;
        continue;
      }

      // The text of an inline note after a table has the line of the content that references it.
      if (token.type === "table_close") {
        row = undefined;
        continue;
      }

      if (token.type !== "inline") continue;

      const open = state.tokens[i - 1];

      if (!token.map && row?.map) {
        token.meta = { ...token.meta, contentLine: row.map[0] };
      } else if (token.map && open?.type === "heading_open" && open.markup.startsWith("#")) {
        const source = sources[i]!;
        let at = getBlockStart(source, token.map[0]) + open.markup.length;
        while (/[^\S\n]/.test(source.text[at] ?? "")) at++;
        token.meta = { ...token.meta, contentStart: at };
      }
    }
  });

  // An inline element that its paragraph, its emphasis or its link doesn't close is reported, and so is the template
  // of a slot in a paragraph, which Vue reads only as a child of its component.
  md.core.ruler.push("vue_inline_elements", (state) => {
    const env = state.env as PageEnv;
    const sources = findSources(state.tokens, env);

    for (const [index, token] of state.tokens.entries()) {
      if (token.type !== "inline") continue;

      const source = sources[index]!;
      const flow = isFlowParagraph(state.tokens[index - 1]);
      const open: ({ tag: Tag; offset: number } | "markdown")[] = [];

      const reportUnclosed = (item: { tag: Tag; offset: number }, where: string) =>
        diagnoseAt(
          env,
          source,
          "E-ELEMENT-UNCLOSED",
          item.offset,
          `\`<${item.tag.name}>\` is not closed ${where}: close it with \`</${item.tag.name}>\`, or for text write \`\\<${item.tag.name}>\` or put it in backticks.`,
        );

      for (const child of token.children ?? []) {
        if (/^(em|strong|s|link)_open$/.test(child.type)) {
          open.push("markdown");
        } else if (/^(em|strong|s|link)_close$/.test(child.type)) {
          // An element opened inside the emphasis must end with it.
          for (let top = open.pop(); top && top !== "markdown"; top = open.pop()) {
            reportUnclosed(top, "in its emphasis or link");
          }
        }

        const tag = readTag(child);
        if (!tag || tag.kind === "comment" || tag.kind === "self") continue;

        const offset = findOffset(source, child, token);

        if (tag.kind === "open") {
          open.push({ tag, offset });

          const slot = tag.attributes.find(({ name }) => /^(?:#|v-slot(?::|$))/.test(name));
          if (tag.name === "template" && slot && !flow) {
            diagnoseAt(
              env,
              source,
              "E-SLOT-PARAGRAPH",
              offset,
              `\`<template ${slot.name}>\` fills a slot inside a paragraph, where Vue doesn't read it: end its line after \`</template>\`, and leave a blank line after it.`,
            );
          }

          continue;
        }

        const host = open.at(-1);
        if (host !== undefined && host !== "markdown" && host.tag.name === tag.name) {
          open.pop();
          continue;
        }

        diagnoseAt(
          env,
          source,
          "E-CLOSE-UNMATCHED",
          offset,
          host !== undefined && host !== "markdown"
            ? `\`</${tag.name}>\` closes nothing here, and \`<${host.tag.name}>\` is still open: close it with \`</${host.tag.name}>\` first.`
            : `\`</${tag.name}>\` closes nothing in this paragraph: remove it, or open the element before it.`,
        );
      }

      for (const item of open) {
        if (item !== "markdown") reportUnclosed(item, "in its paragraph");
      }
    }
  });

  // Where each block starts on its first line, after the markers of its containers, as markdown-it's block state gives
  // it to every block rule. It runs first and matches nothing, and the innermost block of a line, which holds the
  // content, comes last.
  md.block.ruler.before("table", "vue_block_starts", (state, startLine) => {
    (state.env as PageEnv).source!.starts[startLine] =
      state.bMarks[startLine]! + state.tShift[startLine]!;
    return false;
  });

  md.block.ruler.before("code", "frontmatter", (state, startLine, endLine, silent) => {
    if (startLine !== 0 || state.parentType !== "root") return false;
    const match = FRONTMATTER.exec(state.src);
    if (!match) return false;
    if (silent) return true;
    const end = match[0].length;
    let line = 0;
    while (line < endLine && state.bMarks[line]! < end) line++;
    (state.env as PageEnv).source!.start = end;
    state.line = line;

    return true;
  });

  // An escape stays a token of its own with its source, which the search data writes back.
  md.core.ruler.disable("text_join");

  // Keep where markdown-it's images are in their content, with their URLs, read with markdown-it's own helpers. A
  // reference image has its URL at its definition instead. The image rule as markdown-it has it is found through the
  // public API of its ruler.
  const rules = md.inline.ruler.getRules("");

  md.inline.ruler.disable("image");

  const others = md.inline.ruler.getRules("");

  md.inline.ruler.enable("image");

  const image = rules.find((rule) => !others.includes(rule))!;

  md.inline.ruler.at("image", (state, silent) => {
    const start = state.pos;
    if (!image(state, silent)) return false;
    const token = state.tokens.at(-1);
    if (silent || token?.type !== "image") return true;
    const end = state.pos;
    const meta: { at: ContentSpan; url?: ContentSpan } = { at: [start, end] };
    const { parseLinkLabel, parseLinkDestination } = state.md.helpers;
    let at = parseLinkLabel(state, start + 1, false) + 1;

    state.pos = end;

    if (state.src[at] === "(") {
      at++;
      while (/\s/.test(state.src[at] ?? "")) at++;

      const url = parseLinkDestination(state.src, at, end);
      if (url.ok) meta.url = state.src[at] === "<" ? [at + 1, url.pos - 1] : [at, url.pos];
    }

    token.meta = { ...token.meta, ...meta };
    return true;
  });

  // The HTML blocks of CommonMark that hold text, like `<script>`, and comments.
  md.block.ruler.at(
    "html_block",
    (state, startLine, endLine, silent) => {
      const start = state.bMarks[startLine]! + state.tShift[startLine]!;
      if (state.sCount[startLine]! - state.blkIndent >= 4 || state.src.charCodeAt(start) !== 0x3c)
        return false;

      const first = state.src.slice(start, state.eMarks[startLine]);
      const sequence = RAW_BLOCKS.find(([open]) => open.test(first));
      if (!sequence) return false;
      if (silent) return true;
      let next = startLine + 1;

      if (!sequence[1].test(first)) {
        for (; next < endLine && state.sCount[next]! >= state.blkIndent; next++) {
          if (
            sequence[1].test(
              state.src.slice(state.bMarks[next]! + state.tShift[next]!, state.eMarks[next]),
            )
          ) {
            next++;
            break;
          }
        }
      }

      state.line = next;

      const token = state.push("html_block", "", 0);
      token.map = [startLine, next];
      token.content = state.getLines(startLine, next, state.blkIndent, true);

      return true;
    },
    { alt: ["paragraph", "reference", "blockquote"] },
  );

  // A line of tags is an element. A line of void or self-closing tags can't interrupt a paragraph, as an HTML block of
  // CommonMark can't, and a line with text besides its tags is a paragraph. An element finds its closing line before
  // its content is tokenized, as a quote or a list item finds its lines, so a closing tag inside a container the
  // element doesn't own, like a quote, closes nothing.
  md.block.ruler.before(
    "html_block",
    "vue_element",
    (state, startLine, endLine, silent) => {
      const pos = state.bMarks[startLine]! + state.tShift[startLine]!;
      if (state.src.charCodeAt(pos) !== 0x3c || state.sCount[startLine]! - state.blkIndent >= 4)
        return false;

      const first = scanTag(state.src, pos, state.eMarks[endLine - 1] ?? state.src.length);
      if (!first || first.kind === "comment") return false;
      if (/^(script|style|pre|textarea)$/i.test(first.name) && first.kind !== "close") return false;
      const found = scanTagLine(state, startLine, endLine);
      if (!found) return false;
      if (silent) return found.tags.some((tag) => tag.kind === "open");

      const source = (state.env as PageEnv).source!;
      const open: Scanned[] = [];
      let { tags, endLine: line } = found;

      for (;;) {
        for (const tag of tags) {
          if (tag.kind === "comment" || tag.kind === "self") {
            pushTag(state, tag, 0);
          } else if (tag.kind === "open") {
            pushTag(state, tag, 1);
            open.push(tag);
          } else if (open.at(-1)?.name === tag.name) {
            open.pop();
            pushTag(state, tag, -1);
          } else {
            const top = open.at(-1);
            diagnoseAt(
              state.env,
              source,
              "E-CLOSE-UNMATCHED",
              tag.start,
              top
                ? `\`</${tag.name}>\` closes nothing here, and \`<${top.name}>\` is still open: close it with \`</${top.name}>\` first.`
                : `\`</${tag.name}>\` closes nothing: remove it, or open the element before it.`,
            );
          }
        }

        const element = open.at(-1);
        if (!element) break;

        // The closing line is a line of tags of the element's container with its closing tag, the elements of the same
        // name inside it counted. A fenced code block or a comment can hold a line like that, which closes nothing. The
        // element is unclosed when a line of less indent than the container comes first.
        let close = -1;
        let depth = 0;
        let fence: string | undefined;
        for (let next = line + 1; next < endLine && close < 0; next++) {
          const start = state.bMarks[next]! + state.tShift[next]!;
          if (start < state.eMarks[next]! && state.sCount[next]! < state.blkIndent) break;
          const text = state.src.slice(start, state.eMarks[next]);
          const marker = FENCE.exec(text)?.[1];

          if (fence) {
            if (
              marker &&
              marker[0] === fence[0] &&
              marker.length >= fence.length &&
              !text.slice(marker.length).trim()
            )
              fence = undefined;
            continue;
          }

          if (marker) {
            fence = marker;
            continue;
          }

          if (text.startsWith("<!--")) {
            const end = state.src.indexOf("-->", start + 4);
            if (end < 0) break;
            while (next < endLine - 1 && state.eMarks[next]! < end) next++;
            continue;
          }

          const scanned = scanTagLine(state, next, endLine);
          if (!scanned) continue;

          for (const tag of scanned.tags) {
            if (tag.name !== element.name) continue;
            if (tag.kind === "open") depth++;
            else if (tag.kind === "close" && depth-- === 0) close = next;
          }

          if (close < 0) next = scanned.endLine;
        }

        const to = close < 0 ? endLine : close;
        // markdown-it's tokenize leaves out what is deeper than `maxNesting`.
        if (line + 1 < to && state.level >= state.md.options.maxNesting) {
          diagnoseAt(
            state.env,
            source,
            "E-ELEMENT-DEPTH",
            element.start,
            `The content of \`<${element.name}>\` is nested deeper than ${state.md.options.maxNesting} elements and blocks, which markdown-it leaves out: nest it less.`,
          );
        }

        if (close < 0) {
          diagnoseAt(
            state.env,
            source,
            "E-ELEMENT-UNCLOSED",
            element.start,
            `\`<${element.name}>\` is not closed: close it with \`</${element.name}>\` on a line of its own, at the end of its content.`,
          );

          // The rest of the container is its content, so the other problems of the page are found too.
          tokenizeContent(state, line + 1, endLine);
          line = endLine - 1;
          tags = [];
          open.pop();
          state.push("vue_close", "", -1).info = element.name;
          continue;
        }

        tokenizeContent(state, line + 1, close);

        // The line of the closing tag can open more elements.
        const next = scanTagLine(state, close, endLine)!;
        tags = next.tags;
        line = next.endLine;
      }

      state.line = line + 1;
      return true;
    },
    { alt: ["paragraph", "reference", "blockquote", "list"] },
  );

  md.inline.ruler.at("html_inline", (state, silent) => {
    const tag = scanTag(state.src, state.pos, state.posMax);
    if (!tag) return false;

    if (!silent)
      Object.assign(state.push("html_inline", "", 0), {
        content: tag.raw,
        meta: { tag, at: [state.pos, tag.end] },
      });

    state.pos = tag.end;
    return true;
  });

  // `{{ … }}` is one token, so the Markdown inside it isn't parsed.
  md.inline.ruler.after("text", "vue_interpolation", (state, silent) => {
    const { src, pos } = state;
    if (src.charCodeAt(pos) !== 0x7b || src.charCodeAt(pos + 1) !== 0x7b) return false;
    const end = src.indexOf("}}", pos + 2);
    if (end < 0 || end + 2 > state.posMax) return false;

    if (!silent) {
      const token = state.push("vue_interpolation", "", 0);
      token.content = src.slice(pos + 2, end);
      token.meta = { at: [pos, end + 2] };
    }

    state.pos = end + 2;
    return true;
  });

  return md.use(footnotes);
}
