import path from "node:path";
import { parseSync } from "vite";
import { parse as parseSfc } from "vue/compiler-sfc";

export interface Import {
  specifier: string;
  start: number;
  end: number;
}

export const IMPORTING_FILE = /\.(m?[jt]sx?|vue|md)$/;

export const toPosix = (file: string) => file.split(path.sep).join("/");

export const isInside = (file: string, dir: string) =>
  file === dir || file.startsWith(dir + path.sep);

export function getRelativeSpecifier(from: string, to: string): string {
  const relative = toPosix(path.relative(path.dirname(from), to));
  return relative.startsWith(".") ? relative : `./${relative}`;
}

export function readScriptImports(filename: string, code: string, offset = 0): Import[] {
  const { module, errors } = parseSync(filename, code);
  if (errors[0]) throw new Error(`${filename} has a syntax error: ${errors[0].message}`);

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
    const argument = code.slice(moduleRequest.start, moduleRequest.end);
    if (argument[0] === '"' || argument[0] === "'") {
      add(argument.slice(1, -1), moduleRequest.start, moduleRequest.end);
    }
  }

  return [...imports.values()].sort((a, b) => a.start - b.start);
}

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
