import { createPageEnv } from "../markdown/env";
import { parseLang, readSfcBlock, createSyntaxParser } from "../markdown/syntax";
import { runModule, type RunOptions } from "../vite/config";
import {
  listDeclaredNames,
  createErrorAt,
  keepPart,
  parseScript,
  removePart,
  ScriptError,
  collectUses,
  collectValueImports,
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

export interface ImportRef {
  source: string;
  imported: string;
}

const IMPORTS = "__vuesho_imports";

/** Runs code as the module at `id`, so its imports resolve from that file, and maps the values it imported. */
export async function runCode(
  options: RunOptions,
  id: string,
  { text, lang }: { text: string; lang: string },
) {
  // The runner reports a syntax error.
  const script = parseScript(text, { start: 0, end: text.length, lang });
  const entries = (script instanceof ScriptError ? [] : collectValueImports([script])).map(
    ({ from, imported, local }) =>
      `[${JSON.stringify(from)}, ${JSON.stringify(imported)}, ${local}]`,
  );

  const code = `${text}\nexport const ${IMPORTS} = [${entries.join(", ")}];\n`;
  const virtual = `${id}?vuesho-code`;
  const { module, dependencies } = await runModule(options, virtual, {
    name: "vuesho:code",
    enforce: "pre",
    resolveId: (source) => (source === virtual ? virtual : undefined),
    async load(source) {
      if (source !== virtual) return;

      const stripped = await stripTypes({ code }, `${id}.${lang}`, lang);
      return stripped.code;
    },
  });

  const { [IMPORTS]: imported, ...exports } = module;
  const imports = new Map<unknown, ImportRef>();
  const addImport = (value: unknown, ref: ImportRef) => {
    const isObject = (typeof value === "object" && value !== null) || typeof value === "function";
    if (isObject && !imports.has(value)) imports.set(value, ref);
  };

  for (const [source, name, value] of (imported ?? []) as [string, string, unknown][]) {
    if (name !== "*") {
      addImport(value, { source, imported: name });
      continue;
    }

    // A namespace import maps each of its exports.
    for (const [key, item] of Object.entries(value as object)) {
      addImport(item, { source, imported: key });
    }
  }

  return {
    exports,
    imports,
    dependencies: dependencies.filter((file) => !file.endsWith("?vuesho-code")),
  };
}
