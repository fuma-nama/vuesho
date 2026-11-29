// An ambient declaration can't be imported, so it is referenced, for every program that checks this module, like
// the tests of another package, which reach it through `test/`.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./markdown-it-footnote.d.ts" />
import type { MarkdownIt, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import { FOOTNOTE_TEXTS } from "../i18n/locale";
import { escapeAttribute } from "entities/escape";
import type { RenderEnv } from "./render";
import { readContentLine } from "./env";

/** What `markdown-it-footnote` writes in the meta of a reference: the note's number from 0, and its label. */
type FootnoteMeta = { id: number; label?: string };

interface Numbered {
  /** The number of the note from 0, in the order of the first references. */
  note: number;
  reference: number;
  /** The id of the note as GitHub gives it: its label, or `inline <number>` for an inline note. */
  name: string;
}

/** Footnotes, as GitHub writes them, with the texts of the UI in the language of the page. */
export function footnotes(md: MarkdownIt): void {
  md.use(footnote);

  const numbers = new WeakMap<Token, Numbered>();
  // After the footnote tail, which writes the notes after the content.
  md.core.ruler.after("footnote_tail", "vue_footnotes", (state) => {
    // Number the notes by their first references, across the files the page includes. A label is one note however
    // many times its file is included, and a note no reference reads, like one in a part of a file the page leaves
    // out, goes.
    const { tokens } = state;
    const start = tokens.findIndex((token) => token.type === "footnote_block_open");
    if (start < 0) return;
    const end = tokens.findLastIndex((token) => token.type === "footnote_block_close");
    // The tokens of each note, by its id.
    const groups: (Token[] | undefined)[] = [];
    let group: Token[] = [];

    for (let i = start + 1; i < end; i++) {
      const token = tokens[i]!;
      if (token.type === "footnote_open") {
        group = [];
        groups[(token.meta as FootnoteMeta).id] = group;
      }
      group.push(token);
    }

    const notes = new Map<
      string,
      { note: number; name: string; references: number; group?: Token[] }
    >();

    // The lists of tokens to read: the content, then each note once a reference reads it first.
    const lists = [tokens.slice(0, start)];
    const visit = (list: Token[], inline?: Token) => {
      for (const token of list) {
        if (token.type === "footnote_ref") {
          const { id, label } = token.meta as FootnoteMeta;
          const key = label === undefined ? `#${id}` : `:${label}`;
          let note = notes.get(key);
          if (!note) {
            const own = groups[id];

            groups[id] = undefined;

            const name = encodeURIComponent((label ?? `inline ${notes.size + 1}`).toLowerCase());
            note = { note: notes.size, name, references: 0, group: own };
            notes.set(key, note);
            if (own) lists.push(own);

            // The text of an inline note is in the content that references it, at its lines.
            const text = own?.find((item) => item.type === "inline" && !item.map);
            const line = inline && readContentLine(inline);
            if (text && line !== undefined) text.meta = { ...text.meta, contentLine: line };
          }

          numbers.set(token, { note: note.note, reference: note.references++, name: note.name });
          // The reference as written, which the text of search keeps.
          if (label !== undefined) token.markup = `[^${label}]`;
        }
        if (token.children) visit(token.children, token);
      }
    };

    for (let i = 0; i < lists.length; i++) visit(lists[i]!);

    const block: Token[] = [];

    for (const { note, name, references, group } of notes.values()) {
      if (!group) continue;
      numbers.set(group[0]!, { note, reference: 0, name });

      // The anchors of the note's file give way to one for each reference across the page, where the first was.
      let anchored = false;

      for (const token of group) {
        if (token.type !== "footnote_anchor") {
          block.push(token);
          continue;
        }
        if (anchored) continue;

        anchored = true;
        for (let reference = 0; reference < Math.max(1, references); reference++) {
          const anchor = new state.Token("footnote_anchor", "", 0);
          numbers.set(anchor, { note, reference, name });
          block.push(anchor);
        }
      }
    }

    state.tokens = [...tokens.slice(0, start + 1), ...block, ...tokens.slice(end)];
  });

  const rules = md.renderer.rules;
  const formatSuffix = ({ reference }: Numbered) => (reference ? `-${reference + 1}` : "");

  rules.footnote_ref = (tokens, i, _, env) => {
    const own = numbers.get(tokens[i]!)!;
    // The Markdown numbers the notes, since a page and the files it includes can give two notes one label.
    if ((env as RenderEnv).outputs)
      return `<vuesho-markdown data-markdown="[^${own.note + 1}]"></vuesho-markdown>`;

    const sup = (env as RenderEnv).toTag("sup");
    const a = (env as RenderEnv).toTag("a");
    return `<${sup}><${a} href="#user-content-fn-${own.name}" id="user-content-fnref-${own.name}${formatSuffix(own)}" data-footnote-ref aria-describedby="footnote-label">${own.note + 1}</${a}></${sup}>`;
  };

  rules.footnote_block_open = (_, __, ___, env) => {
    const { toTag, toUiText, outputs } = env as RenderEnv;
    if (outputs) return "";
    return `<${toTag("section")} data-footnotes class="footnotes"><${toTag("h2")} class="sr-only" id="footnote-label">{{ ${toUiText(FOOTNOTE_TEXTS.heading)} }}</${toTag("h2")}>\n<${toTag("ol")}>\n`;
  };

  rules.footnote_block_close = (_, __, ___, env) =>
    (env as RenderEnv).outputs
      ? ""
      : `</${(env as RenderEnv).toTag("ol")}>\n</${(env as RenderEnv).toTag("section")}>\n`;

  rules.footnote_open = (tokens, i, _, env) => {
    const { name, note } = numbers.get(tokens[i]!)!;
    if ((env as RenderEnv).outputs) return `<vuesho-footnote data-label="${note + 1}">\n`;
    return `<${(env as RenderEnv).toTag("li")} id="user-content-fn-${name}">\n`;
  };

  rules.footnote_close = (_, __, ___, env) =>
    (env as RenderEnv).outputs ? "</vuesho-footnote>\n" : `</${(env as RenderEnv).toTag("li")}>\n`;

  rules.footnote_anchor = (tokens, i, _, env) => {
    const { toTag, toUiText, outputs } = env as RenderEnv;
    if (outputs) return "";
    const own = numbers.get(tokens[i]!)!;
    const label = toUiText(FOOTNOTE_TEXTS.backReference, {
      reference: `${own.note + 1}${formatSuffix(own)}`,
    });

    const more = own.reference ? `<${toTag("sup")}>${own.reference + 1}</${toTag("sup")}>` : "";
    return ` <${toTag("a")} href="#user-content-fnref-${own.name}${formatSuffix(own)}" data-footnote-backref :aria-label="${escapeAttribute(label)}" class="data-footnote-backref">↩${more}</${toTag("a")}>`;
  };
}
