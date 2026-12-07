// An ambient declaration can't be imported.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./markdown-it-footnote.d.ts" />
import type { MarkdownIt, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import { FOOTNOTE_TEXTS } from "../i18n/locale";
import { escapeAttribute } from "entities/escape";
import type { RenderEnv } from "./render";
import { readContentLine } from "./env";

type FootnoteMeta = { id: number; label?: string };

interface Numbered {
  note: number;
  reference: number;
  name: string;
}

export function footnotes(md: MarkdownIt): void {
  md.use(footnote);

  const numbers = new WeakMap<Token, Numbered>();
  md.core.ruler.after("footnote_tail", "vue_footnotes", (state) => {
    const { tokens } = state;
    const start = tokens.findIndex((token) => token.type === "footnote_block_open");
    if (start < 0) return;
    const end = tokens.findLastIndex((token) => token.type === "footnote_block_close");
    const noteTokensById: (Token[] | undefined)[] = [];
    let group: Token[] = [];

    for (let i = start + 1; i < end; i++) {
      const token = tokens[i]!;
      if (token.type === "footnote_open") {
        group = [];
        noteTokensById[(token.meta as FootnoteMeta).id] = group;
      }
      group.push(token);
    }

    const notes = new Map<
      string,
      { note: number; name: string; references: number; group?: Token[] }
    >();

    const scanQueue = [tokens.slice(0, start)];
    const visit = (list: Token[], inline?: Token) => {
      for (const token of list) {
        if (token.type === "footnote_ref") {
          const { id, label } = token.meta as FootnoteMeta;
          const key = label === undefined ? `#${id}` : `:${label}`;
          let note = notes.get(key);
          if (!note) {
            const noteTokens = noteTokensById[id];

            noteTokensById[id] = undefined;

            const name = encodeURIComponent((label ?? `inline ${notes.size + 1}`).toLowerCase());
            note = { note: notes.size, name, references: 0, group: noteTokens };
            notes.set(key, note);
            if (noteTokens) scanQueue.push(noteTokens);

            const text = noteTokens?.find((item) => item.type === "inline" && !item.map);
            const line = inline && readContentLine(inline);
            if (text && line !== undefined) text.meta = { ...text.meta, contentLine: line };
          }

          numbers.set(token, { note: note.note, reference: note.references++, name: note.name });
          if (label !== undefined) token.markup = `[^${label}]`;
        }
        if (token.children) visit(token.children, token);
      }
    };

    for (let i = 0; i < scanQueue.length; i++) visit(scanQueue[i]!);

    const block: Token[] = [];

    for (const { note, name, references, group } of notes.values()) {
      if (!group) continue;
      numbers.set(group[0]!, { note, reference: 0, name });

      let anchorWritten = false;

      for (const token of group) {
        if (token.type !== "footnote_anchor") {
          block.push(token);
          continue;
        }
        if (anchorWritten) continue;

        anchorWritten = true;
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
    if ((env as RenderEnv).outputs) {
      return `<vuesho-markdown data-markdown="[^${own.note + 1}]"></vuesho-markdown>`;
    }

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
