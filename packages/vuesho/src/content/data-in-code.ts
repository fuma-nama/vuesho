import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { createPageEnv } from "../markdown/env";
import { parseLang, readSfcBlock, createSyntaxParser } from "../markdown/syntax";
import { escapeRegExp } from "../routes/paths";
import {
  listDeclaredNames,
  createErrorAt,
  keepPart,
  parseScript,
  removePart,
  ScriptError,
  collectUses,
  stripTypes,
} from "../vite/macro";

interface PageScript {
  content: string;
  offset: number;
  lang: string;
}

let parser: ReturnType<typeof createSyntaxParser> | undefined;

function readFrontmatter({ content, offset, lang }: PageScript, text: string, file: string) {
  if (!content.includes("frontmatter")) return;

  const script = parseScript(text, { start: offset, end: offset + content.length, lang });
  // Vue's compiler reports the syntax error of the page.
  if (script instanceof ScriptError) return;

  // `export { frontmatter }` exports it too, which the build would leave out.
  const statement = script.body.find((each) => {
    if (each.type !== "ExportNamedDeclaration") return false;
    if (listDeclaredNames(each).includes("frontmatter")) return true;

    const specifiers = each.specifiers as { exported: { name?: string; value?: string } }[];
    return specifiers.some(({ exported }) => (exported.name ?? exported.value) === "frontmatter");
  });
  if (!statement) return;

  if (
    !statement.declaration ||
    listDeclaredNames(statement).length > 1 ||
    statement.declaration.kind !== "const"
  ) {
    throw createErrorAt(
      file,
      text,
      statement.start,
      "Declare `frontmatter` in a statement of its own, like `export const frontmatter = { ... }`: the build runs it apart from the page.",
    );
  }

  return { script, statement, uses: collectUses([script], [statement]) };
}

export function extractFrontmatterModule(
  source: string,
  file: string,
): { text: string; lang: string } | undefined {
  // Most pages have none, and skip the parse.
  if (!source.includes("<script") || !source.includes("frontmatter")) return;

  // The page is parsed with the compiler's syntax, so its `<script>` is the one the compiler finds.
  parser ??= createSyntaxParser();

  const env = createPageEnv(file);

  for (const token of parser.parse(source, env)) {
    const found = readSfcBlock(token, env.source!);
    if (found?.block.kind !== "script") continue;

    const { block, contentOffset } = found;
    const lang = parseLang(block.attrs) ?? "js";
    const read = readFrontmatter(
      { content: block.content, offset: contentOffset, lang },
      source,
      file,
    );
    if (!read) return;

    const s = keepPart(source, [read.script], [read.statement], read.uses.keys());

    return { text: s.slice(read.script.start, read.script.end).trim(), lang };
  }
}

export function stripFrontmatter(script: PageScript, text: string, file: string): string {
  const read = readFrontmatter(script, text, file);
  if (!read) return script.content;

  const s = removePart(text, [read.script], [read.statement], read.uses.keys());

  return s.slice(read.script.start, read.script.end);
}

/** The query of the module of a page's frontmatter in code, like `page.md?vuesho-frontmatter`. */
const FRONTMATTER_QUERY = "?vuesho-frontmatter";

export const toFrontmatterModuleId = (file: string) => file + FRONTMATTER_QUERY;

/**
 * Loads the module of a page's frontmatter in code: the `<script>` of the page with only the frontmatter and what it
 * uses, without types. The build runs it to read the data of the page, and the data imports it to refer to a value of
 * the code that isn't data.
 */
export function frontmatterModulePlugin(): Plugin {
  return {
    name: "vuesho:frontmatter",
    load: {
      filter: { id: new RegExp(`${escapeRegExp(FRONTMATTER_QUERY)}$`) },
      async handler(id) {
        const file = id.slice(0, -FRONTMATTER_QUERY.length);
        const code = extractFrontmatterModule(await readFile(file, "utf8"), file);
        if (!code) return "export {};";

        const stripped = await stripTypes({ code: code.text }, `${file}.${code.lang}`, code.lang);
        return stripped.code;
      },
    },
  };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Whether a value is JSON or a `Date`, which the data of a page holds as it is. */
export function isData(value: unknown): boolean {
  if (value === null || ["undefined", "string", "boolean", "number"].includes(typeof value)) {
    return true;
  }
  if (value instanceof Date) return true;
  if (!Array.isArray(value) && !isPlainObject(value)) return false;

  return Object.values(value).every(isData);
}

/** Where a value of code is: the export expression that made it, like `default({})`, and the path to it, like `["icon"]`. */
export interface CodeValue {
  root: string;
  path: string;
}

/**
 * Records each object and function that `value` holds by where it is, so the data of a file can refer to a value of its
 * code that isn't data. The walk enters arrays and plain objects only, and keeps the first path that reaches a value.
 */
export function recordCodeValues(
  values: Map<unknown, CodeValue>,
  value: unknown,
  root: string,
  path = "",
) {
  const isObject = typeof value === "object" && value !== null;
  if ((!isObject && typeof value !== "function") || values.has(value)) return;

  values.set(value, { root, path });
  if (!isObject || !(Array.isArray(value) || isPlainObject(value))) return;

  for (const [key, item] of Object.entries(value)) {
    recordCodeValues(values, item, root, `${path}[${JSON.stringify(key)}]`);
  }
}
