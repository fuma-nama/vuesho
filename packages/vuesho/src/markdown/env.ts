import path from "node:path";
import type { Env, Token } from "markdown-it";
import type { PageData } from "../site/types";

/** The environment of markdown-it a page parses with, which the rules of a plugin read. */
export interface MarkdownEnv extends Env {
  /** The file being parsed: the page, or a file it includes while the core rules before the include read it. */
  file: string;
  /** Files and folders the page reads besides its own, which compile it again in development when they change. */
  dependencies: string[];
  /** The fields that rules give the page data of the page, as JSON values. */
  pageData: Partial<PageData> & Record<string, unknown>;
}

export interface Source {
  file: string;
  text: string;
  start?: number;
  starts: number[];
  embed?: { in: Source; lines: [number, number]; range: [number, number] };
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

export const getLineStart = (source: Text, line: number): number =>
  getLineStarts(source)[line] ?? source.text.length;

export const getLineEnd = (source: Text, line: number): number => {
  const next = getLineStarts(source)[line + 1];
  return next === undefined ? source.text.length : next - 1;
};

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

export function toPosition(source: Text, offset: number) {
  const line = findLine(source, offset);
  return { line: line + 1, column: offset - getLineStarts(source)[line]! + 1 };
}

export const getBlockStart = (source: Source, line: number): number =>
  source.starts[line] ?? getLineStart(source, line);

export type ContentSpan = [start: number, end: number];

export function readTagSpan(token: Token): { start: number; end: number } | undefined {
  const meta = token.meta as { start?: number; end?: number; generated?: true } | null;
  return meta?.end !== undefined && !meta.generated
    ? { start: meta.start!, end: meta.end }
    : undefined;
}

export const readContentLine = (inline: Token): number | undefined =>
  inline.map?.[0] ?? (inline.meta as { contentLine?: number } | null)?.contentLine;

const texts = new WeakMap<Token, Text>();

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

  if (k === 0) {
    const start = (inline.meta as { contentStart?: number } | null)?.contentStart;
    return (start ?? getBlockStart(source, first)) + index;
  }

  let end = getLineEnd(source, first + k);

  if (k === findLine(text, text.text.length)) {
    while (/\s/.test(source.text[end - 1] ?? "")) end--;
  }

  const rest = getLineEnd(text, k) - index;
  return Math.max(getLineStart(source, first + k), end - rest);
}

export function findOffset(source: Source, token: Token, inline?: Token): number {
  if (inline) {
    const span = (token.meta as { at?: ContentSpan } | null)?.at;
    return findContentOffset(source, inline, span?.[0] ?? 0);
  }
  const tag = readTagSpan(token);
  if (tag) return tag.start;
  return token.map ? getBlockStart(source, token.map[0]) : 0;
}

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
