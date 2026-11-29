import path from "node:path";
import type { Env, Token } from "markdown-it";
import type { PageData } from "../site/types";

// The entry `vuesho/markdown` exports this module's API, so it imports nothing of the compiler.

/** The environment of markdown-it a page parses with, which the rules of a plugin read. */
export interface MarkdownEnv extends Env {
  /** The file being parsed: the page, or a file it includes while the core rules before the include read it. */
  file: string;
  /** Files and folders the page reads besides its own, which compile it again in development when they change. */
  dependencies: string[];
  /** The fields that rules give the page data of the page, as JSON values. */
  pageData: Partial<PageData> & Record<string, unknown>;
}

/** A file the tokens come from, with the text markdown-it reads (`\n` for each line ending). */
export interface Source {
  file: string;
  text: string;
  start?: number;
  starts: number[];
  embed?: { in: Source; lines: [number, number]; range: [number, number] };
  /**
   * For a Markdown file at one include, the props the include gives it, each as the code of its value where the include
   * is. Its expressions read only these, as its component does.
   */
  props?: ReadonlyMap<string, string>;
}

export interface Diagnostic {
  code: string;
  message: string;
  offset: number;
  source: Source;
}

interface ModuleImport {
  target: string;
  relative: boolean;
  name: string;
  local: string;
}

export interface PageEnv extends MarkdownEnv {
  diagnostics: Diagnostic[];
  modules: Map<string, ModuleImport>;
  source?: Source;
  sources: WeakMap<Token, Source>;
}

/** The environment of a page's parse, before it reads anything. */
export const createPageEnv = (file: string): PageEnv => ({
  file,
  diagnostics: [],
  dependencies: [],
  pageData: {},
  sources: new WeakMap(),
  modules: new Map(),
});

export interface Text {
  text: string;
}

// The offsets where the lines of each text start, so an offset finds its line in logarithmic time.
const indexes = new WeakMap<Text, number[]>();

function getLineStarts(source: Text): number[] {
  let starts = indexes.get(source);
  if (starts) return starts;
  const { text } = source;

  starts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
  indexes.set(source, starts);

  return starts;
}

/** The offset where a line starts, from 0, or the end of the text past the last line. */
export const getLineStart = (source: Text, line: number): number =>
  getLineStarts(source)[line] ?? source.text.length;

export const getLineEnd = (source: Text, line: number): number => {
  const next = getLineStarts(source)[line + 1];
  return next === undefined ? source.text.length : next - 1;
};

/** The line of an offset, from 0. */
export function findLine(source: Text, offset: number): number {
  const starts = getLineStarts(source);
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }

  return low;
}

/** The line and column of an offset, from 1. */
export function toPosition(source: Text, offset: number) {
  const line = findLine(source, offset);
  return { line: line + 1, column: offset - getLineStarts(source)[line]! + 1 };
}

export const getBlockStart = (source: Source, line: number): number =>
  source.starts[line] ?? getLineStart(source, line);

/** Where a token is in the text the inline rules read: the content of its inline token. */
export type ContentSpan = [start: number, end: number];

/** An element a rule emits has no place there. */
export function readTagSpan(token: Token): { start: number; end: number } | undefined {
  const meta = token.meta as { start?: number; end?: number; generated?: true } | null;
  return meta?.end !== undefined && !meta.generated
    ? { start: meta.start!, end: meta.end }
    : undefined;
}

/** The line of a content from 0: its block's first line, or for a cell or a note, which have none, a line a rule gives. */
export const readContentLine = (inline: Token): number | undefined =>
  inline.map?.[0] ?? (inline.meta as { contentLine?: number } | null)?.contentLine;

const texts = new WeakMap<Token, Text>();

/**
 * The first line of a content starts where the parse places it, and a later one ends its line, as CommonMark cuts a
 * paragraph (4.8). A content without lines of its own, like a cell or an inline note, is at the start of the line of the
 * index, whose columns markdown-it doesn't keep.
 */
export function findContentOffset(source: Source, inline: Token, index: number): number {
  const first = readContentLine(inline);
  if (first === undefined) return 0;

  let text = texts.get(inline);
  if (!text) {
    text = { text: inline.content };
    texts.set(inline, text);
  }

  const k = findLine(text, index);
  if (!inline.map) return getLineStart(source, first + k);

  // A content starts where its block does, or after the `#`s of an ATX heading.
  if (k === 0) {
    const start = (inline.meta as { contentStart?: number } | null)?.contentStart;
    return (start ?? getBlockStart(source, first)) + index;
  }

  let end = getLineEnd(source, first + k);

  // markdown-it trims a content, whose last line is before the underline of a setext heading.
  if (k === findLine(text, text.text.length)) {
    while (/\s/.test(source.text[end - 1] ?? "")) end--;
  }

  const rest = getLineEnd(text, k) - index;
  return Math.max(getLineStart(source, first + k), end - rest);
}

export function findOffset(source: Source, token: Token, inline?: Token): number {
  // The inline rules record the span of a tag, a `{{ }}` or an image in the content of its inline token.
  if (inline) {
    const span = (token.meta as { at?: ContentSpan } | null)?.at;
    return findContentOffset(source, inline, span?.[0] ?? 0);
  }
  const tag = readTagSpan(token);
  if (tag) return tag.start;
  return token.map ? getBlockStart(source, token.map[0]) : 0;
}

/**
 * A token a rule adds without one, like one a plugin pushes, takes the source of the token before it, which is the
 * content it belongs to.
 */
export function findSources(tokens: readonly Token[], env: PageEnv): Source[] {
  const sources: Source[] = [];
  let current = env.source!;

  for (const token of tokens) {
    current = env.sources.get(token) ?? current;
    sources.push(current);
  }

  return sources;
}

export function diagnoseAt(
  env: Env,
  source: Source,
  code: string,
  offset: number,
  message: string,
): void {
  (env as PageEnv).diagnostics.push({ code, message, offset, source });
}

/** Reports a problem at `token`, in its file. The page then fails with all of its problems. */
export function diagnose(state: { env: Env }, token: Token, code: string, message: string): void {
  const env = state.env as PageEnv;

  // Tokens get their source when the include runs, so a rule before it reads the file being parsed.
  const source = env.sources.get(token) ?? env.source!;
  diagnoseAt(env, source, code, findOffset(source, token), message);
}

/**
 * Imports the export `name` of a module into the page, and returns the name an element reads it by. A specifier that
 * starts with `./` or `../` is relative to the file of `token`.
 */
export function importBinding(
  state: { env: Env },
  token: Token,
  specifier: string,
  name = "default",
): string {
  const env = state.env as PageEnv;
  const relative = /^\.\.?\//.test(specifier);
  const from = env.sources.get(token)?.file ?? env.file;
  const target = relative ? path.resolve(path.dirname(from), specifier) : specifier;
  const key = `${target}\0${name}`;

  let found = env.modules.get(key);
  if (!found) {
    found = { target, relative, name, local: `_md_module${env.modules.size}` };
    env.modules.set(key, found);
  }

  return found.local;
}

export function inheritSource(env: Env, token: Token, from: Token): void {
  const { sources } = env as PageEnv;
  const source = sources.get(from);
  if (source) sources.set(token, source);
}

/** The search records of a token, which a rule of a plugin adds. */
export interface TokenRecord {
  /** The id of the heading it goes under. @defaultValue the heading before the token */
  heading?: string;
  content: string;
  /** The table of a record that is one of its rows. */
  table?: string;
}

/**
 * The search records of a token, like a code block, which a rule of a plugin adds. They replace the records of the token
 * and of its content.
 */
export function getStructuredData(token: Token): TokenRecord[] {
  token.meta ??= {};

  const meta = token.meta as { structuredData?: TokenRecord[] };
  meta.structuredData ??= [];
  return meta.structuredData;
}
