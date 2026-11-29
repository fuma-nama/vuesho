import { decodeHTMLAttribute } from "entities/decode";
import type { StateBlock, StateCore, Token } from "markdown-it";
import type { IncludeSite } from "./include";
import { inheritSource } from "./env";

export interface Attribute {
  name: string;
  value: string | null;
}

export interface Tag {
  kind: "open" | "close" | "self" | "comment";
  name: string;
  end: number;
  raw: string;
  attributes: Attribute[];
}

/** The Markdown in place of an element of a plugin: text, or text and expressions over the props of the page. */
export interface ElementOutputs {
  markdown: string | (string | { expression: string })[];
}

export type ElementMeta = { kind: Tag["kind"]; attributes: Attribute[] } & (
  | { start: number; end: number; generated?: undefined }
  | {
      generated: true;
      outputs?: ElementOutputs;
      include?: IncludeSite;
    }
);

type ElementState = Pick<StateBlock, "push" | "line" | "env"> | Pick<StateCore, "Token" | "env">;

/**
 * Emits a token of an element of Vue's template, which the renderer writes around the tokens between it and its
 * closing token. In a core rule, `from` is the token it is made from, whose lines a problem of it is at. `outputs` of an
 * opening element replace it in the page's Markdown and leave its content out of search.
 */
export function createVueElement(
  state: ElementState,
  name: string,
  attributes: Readonly<Record<string, string | null>>,
  nesting: 1,
  from: Token,
  outputs: ElementOutputs,
): Token;
export function createVueElement(
  state: ElementState,
  name: string,
  attributes: Readonly<Record<string, string | null>>,
  nesting: 1 | -1,
  from?: Token,
): Token;
export function createVueElement(
  state: ElementState,
  name: string,
  attributes: Readonly<Record<string, string | null>>,
  nesting: 1 | -1,
  from?: Token,
  outputs?: ElementOutputs,
): Token {
  const type = nesting === 1 ? "vue_open" : "vue_close";

  let token: Token;
  if ("push" in state) {
    token = state.push(type, "", nesting);
    token.map = from?.map ?? [state.line, state.line + 1];
  } else {
    token = new state.Token(type, "", nesting);
    token.map = from?.map ?? null;
    if (from) inheritSource(state.env, token, from);
  }

  token.info = name;
  token.block = true;
  token.meta = {
    kind: nesting === 1 ? "open" : "close",
    attributes: Object.entries(attributes).map(([key, value]) => ({ name: key, value })),
    generated: true,
    ...(outputs && { outputs }),
  } satisfies ElementMeta;

  return token;
}

export const readIncludeSite = (token: Token): IncludeSite | undefined =>
  token.type === "vue_open" || token.type === "vue_close"
    ? (token.meta as { include?: IncludeSite } | null)?.include
    : undefined;

export function readTag(token: Token | undefined): Tag | undefined {
  if (!token) return;
  if (token.type === "html_inline") return (token.meta as { tag?: Tag } | null)?.tag;
  if (!/^vue_(open|close|tag)$/.test(token.type)) return;
  // The closing token of an unclosed element has no meta, and the page already reports a problem there.
  const meta = token.meta as ElementMeta | null;

  return meta
    ? { kind: meta.kind, name: token.info, end: 0, raw: token.content, attributes: meta.attributes }
    : undefined;
}

/**
 * The attributes of the tag of a `vue_open`, `vue_tag` or `html_inline` token, with their values decoded as Vue's parser
 * reads them. An element that `createVueElement()` writes has the attributes it was given.
 */
export function readTagAttributes(token: Token): readonly Readonly<Attribute>[] | undefined {
  const attributes = readTag(token)?.attributes;
  if (!attributes || (token.meta as Partial<ElementMeta> | null)?.generated) return attributes;
  return attributes.map(({ name, value }) => ({
    name,
    value: value === null ? null : decodeHTMLAttribute(value),
  }));
}

/**
 * Replaces each element named `name` with the tokens `replace` gives for its tag and its closing tag, or keeps it when
 * `replace` gives none. An element is a `vue_tag`, or a `vue_open` with the tokens up to its `vue_close`, which go with
 * it. A tag in a paragraph continues its text, so it is no element. The first token of a replacement takes the lines of
 * the whole element, which its `outputs` then replace in the page's Markdown, to the closing tag on a later line.
 */
export function replaceElements(
  tokens: readonly Token[],
  name: string | ReadonlySet<string>,
  replace: (tag: Token, close: Token | undefined) => Token[] | undefined,
): Token[] {
  const out: Token[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tag = tokens[i]!;
    const named = typeof name === "string" ? tag.info === name : name.has(tag.info);
    if (!named || (tag.type !== "vue_tag" && tag.type !== "vue_open")) {
      out.push(tag);
      continue;
    }

    let end = i;

    if (tag.type === "vue_open") {
      do end++;
      while (
        end < tokens.length &&
        !(tokens[end]!.type === "vue_close" && tokens[end]!.level === tag.level)
      );
    }

    const close = tokens[end]?.type === "vue_close" ? tokens[end] : undefined;
    const replaced = replace(tag, close);
    if (replaced?.[0] && tag.map && close?.map) replaced[0].map = [tag.map[0], close.map[1]];
    out.push(...(replaced ?? tokens.slice(i, end + 1)));
    i = end;
  }

  return out;
}
