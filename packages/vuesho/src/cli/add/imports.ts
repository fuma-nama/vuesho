// The imports of the files that `vuesho add` copies or rewrites, read with the parsers of Vite and Vue. The build of a
// package reads its sources with it too (`sourcesBuild()` of `scripts/package.ts`), which loads it by path, so it
// imports packages only.
import path from "node:path";
import { parseSync } from "vite";
import { parse as parseSfc } from "vue/compiler-sfc";

/** An import of a file: its specifier, and the offsets of its string literal, quotes included. */
export interface Import {
  specifier: string;
  start: number;
  end: number;
}

/** The files that have imports: scripts and Vue components, and Markdown pages, whose `<script>` blocks do. */
export const IMPORTING_FILE = /\.(m?[jt]sx?|vue|md)$/;

/** A path with `/`. */
export const toPosix = (file: string) => file.split(path.sep).join("/");

/** Whether a file is a folder or inside it. */
export const isInside = (file: string, dir: string) =>
  file === dir || file.startsWith(dir + path.sep);

/** A relative specifier from a file to another, which starts with `.`. */
export function getRelativeSpecifier(from: string, to: string): string {
  const relative = toPosix(path.relative(path.dirname(from), to));
  return relative.startsWith(".") ? relative : `./${relative}`;
}

/**
 * The imports of a script, static and dynamic, and the re-exports, at their offsets in the file that holds the script
 * at `offset`. `filename` gives the language by its extension, like `x.ts`.
 */
export function readScriptImports(filename: string, code: string, offset = 0): Import[] {
  const { module, errors } = parseSync(filename, code);
  if (errors[0]) throw new Error(`${filename} has a syntax error: ${errors[0].message}`);

  // Each name of `export { a, b } from "./x"` is an entry with the same literal, so they are keyed by their offsets.
  const imports = new Map<number, Import>();
  const add = (specifier: string, start: number, end: number) =>
    imports.set(start, { specifier, start: start + offset, end: end + offset });

  for (const { moduleRequest } of module.staticImports) {
    add(moduleRequest.value, moduleRequest.start, moduleRequest.end);
  }
  for (const { entries } of module.staticExports) {
    for (const { moduleRequest } of entries) {
      if (moduleRequest) add(moduleRequest.value, moduleRequest.start, moduleRequest.end);
    }
  }
  for (const { moduleRequest } of module.dynamicImports) {
    // The argument of `import()` is an expression, and only a string literal names a file.
    const argument = code.slice(moduleRequest.start, moduleRequest.end);
    if (argument[0] === '"' || argument[0] === "'") {
      add(argument.slice(1, -1), moduleRequest.start, moduleRequest.end);
    }
  }

  return [...imports.values()].sort((a, b) => a.start - b.start);
}

/** The imports of a script or of the scripts of a Vue component. */
export function readImports(file: string, code: string): Import[] {
  if (!file.endsWith(".vue")) return readScriptImports(file, code);

  const { descriptor, errors } = parseSfc(code, { filename: file });
  if (errors[0]) throw errors[0];

  const imports: Import[] = [];
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue;
    const filename = `${file}.${block.lang ?? "js"}`;
    imports.push(...readScriptImports(filename, block.content, block.loc.start.offset));
  }
  return imports;
}

/** Rewrites each import to what `replace` returns for its specifier, or leaves it with `undefined`. */
export function replaceImports(
  code: string,
  imports: Import[],
  replace: (specifier: string) => string | undefined,
): string {
  let out = "";
  let last = 0;
  for (const { specifier, start, end } of imports) {
    const next = replace(specifier);
    if (next === undefined) continue;
    const quote = code[start];
    out += `${code.slice(last, start)}${quote}${next}${quote}`;
    last = end;
  }
  return out + code.slice(last);
}
