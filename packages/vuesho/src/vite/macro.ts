import { transformWithOxc } from "vite";
import {
  babelParse,
  extractIdentifiers,
  MagicString,
  parse as parseSFC,
  walkIdentifiers,
} from "vue/compiler-sfc";
import { toPosition } from "../markdown/env";
import { VueshoError } from "../site/error";
import { camelize } from "../vue-template";

// Vue bundles Babel's parser, so the build reads its nodes by their fields.
export interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: any;
}

export const createErrorAt = (file: string, code: string, offset: number, message: string) =>
  new VueshoError(message, { file, ...toPosition({ text: code }, offset) });

const detectLang = (file: string) => /\.[cm]?(\w+)$/.exec(file)?.[1] ?? "js";

export class ScriptError {
  constructor(
    readonly offset: number,
    readonly message: string,
  ) {}
}

export function tryParse(code: string, lang: string, start = 0): Node | ScriptError {
  const plugins = ["importAttributes"];

  if (lang.endsWith("x")) plugins.push("jsx");

  if (lang.startsWith("ts")) {
    plugins.push("typescript", "explicitResourceManagement", "decorators-legacy");
  }

  try {
    return babelParse(code, {
      sourceType: "module",
      plugins: plugins as never,
      startIndex: start,
    }).program as never;
  } catch (error) {
    const { message, pos } = error as { message: string; pos?: number };
    // Babel ends its message with the position, which the caller writes itself.
    return new ScriptError(pos ?? start, message.replace(/ \(\d+:\d+\)$/, ""));
  }
}

export interface Script {
  start: number;
  end: number;
  lang: string;
  setup: boolean;
  body: Node[];
}

export function parseScript(
  source: string,
  { start, end, lang, setup = false }: Omit<Script, "body" | "setup"> & { setup?: boolean },
): Script | ScriptError {
  const program = tryParse(source.slice(start, end), lang, start);
  return program instanceof ScriptError
    ? program
    : { start, end, lang, setup, body: program.body as Node[] };
}

export function parseFileScripts(
  source: string,
  file: string,
): { scripts: Script[]; external: boolean } | undefined {
  let blocks = [{ start: 0, end: source.length, lang: detectLang(file), setup: false }];
  let external = false;

  if (file.endsWith(".vue")) {
    const { descriptor, errors } = parseSFC(source, {
      filename: file,
      sourceMap: false,
    });
    if (errors.length > 0) return;
    const { script, scriptSetup, template, styles, customBlocks } = descriptor;

    external = [script, scriptSetup, template, ...styles, ...customBlocks].some(
      (block) => block?.src,
    );

    blocks = [];

    for (const block of [script, scriptSetup]) {
      if (!block || block.src) continue;
      blocks.push({
        start: block.loc.start.offset,
        end: block.loc.end.offset,
        lang: block.lang ?? "js",
        setup: block === scriptSetup,
      });
    }
  }

  const scripts: Script[] = [];

  for (const block of blocks) {
    const script = parseScript(source, block);
    if (script instanceof ScriptError) return;
    scripts.push(script);
  }

  return { scripts, external };
}

export function listDeclaredNames(node: Node): string[] {
  if (node.local) return [node.local.name];
  const target = node.type.startsWith("Export") && node.declaration ? node.declaration : node;
  if (target.type === "ImportDeclaration") {
    return (target.specifiers as Node[]).map((specifier) => specifier.local.name);
  }
  if (target.type === "VariableDeclaration") {
    const names: string[] = [];
    for (const declarator of target.declarations as Node[]) {
      for (const id of extractIdentifiers(declarator.id)) names.push(id.name);
    }

    return names;
  }

  const declares = /^(Function|Class|TSEnum|TSModule|TSImportEquals)Declaration$/;
  return declares.test(target.type) && target.id ? [target.id.name] : [];
}

interface ValueImport {
  declaration: Node;
  specifier: Node;
  local: string;
  imported: string;
  from: string;
}

export function collectValueImports(scripts: readonly Script[]): ValueImport[] {
  const out: ValueImport[] = [];

  for (const script of scripts) {
    for (const declaration of script.body) {
      if (declaration.type !== "ImportDeclaration" || declaration.importKind === "type") continue;

      for (const specifier of declaration.specifiers as Node[]) {
        if (specifier.importKind === "type") continue;

        let imported: string = specifier.imported?.name ?? specifier.imported?.value;
        if (specifier.type === "ImportDefaultSpecifier") imported = "default";
        else if (specifier.type === "ImportNamespaceSpecifier") imported = "*";

        out.push({
          declaration,
          specifier,
          local: specifier.local.name,
          imported,
          from: declaration.source.value,
        });
      }
    }
  }

  return out;
}

export function collectUses(scripts: readonly Script[], roots: Iterable<Node>): Map<Node, Node> {
  const declaredBy = new Map<string, Node>();
  const declare = (node: Node) => {
    for (const name of listDeclaredNames(node)) declaredBy.set(name, node);
  };

  for (const script of scripts) {
    for (const statement of script.body) {
      if (statement.type !== "ImportDeclaration") declare(statement);
      else for (const specifier of statement.specifiers as Node[]) declare(specifier);
    }
  }

  const found = new Map<Node, Node>();
  const queue = [...roots];
  for (const node of queue) {
    if (node.local || node.type === "ImportDeclaration") continue;
    walkIdentifiers(node as never, (identifier, _parent, _stack, _isReference, isLocal) => {
      const at = identifier as never as Node;
      if (isLocal) return;
      const declaration = declaredBy.get(at.name);
      if (!declaration || declaration === node || found.has(declaration)) return;
      found.set(declaration, at);
      queue.push(declaration);
    });
  }

  return found;
}

const NOT_NODES = new Set(["loc", "range", "extra", "leadingComments", "trailingComments"]);

function collectReadNames(node: Node, cut: readonly Node[], out: Set<string>): void {
  const isCut = (at: Node) => cut.some((each) => at.start >= each.start && at.end <= each.end);

  walkIdentifiers(node as never, (identifier, _parent, _stack, _isReference, isLocal) => {
    if (!isLocal && !isCut(identifier as never)) out.add(identifier.name);
  });

  const collectTypeNames = (at: Node, inType: boolean) => {
    if (isCut(at)) return;

    const typed = inType || at.type.startsWith("TS");
    if (typed && at.type === "Identifier") out.add(at.name);

    for (const [key, value] of Object.entries(at)) {
      if (NOT_NODES.has(key) || typeof value !== "object" || value === null) continue;

      if (!Array.isArray(value)) {
        if (typeof value.type === "string") collectTypeNames(value, typed);
        continue;
      }

      for (const child of value) {
        if (typeof child?.type === "string") collectTypeNames(child, typed);
      }
    }
  };

  collectTypeNames(node, false);
}

export function findOnlyUsedBy(
  source: string,
  scripts: readonly Script[],
  roots: readonly Node[],
  candidates: Iterable<Node>,
): Set<Node> {
  const own = [...candidates];
  const cut = [...roots, ...own];
  const named = new Set<string>();

  for (const script of scripts) {
    for (const statement of script.body) {
      if (statement.type !== "ImportDeclaration") collectReadNames(statement, cut, named);
    }
  }

  let rest = "";
  let last = 0;

  for (const script of scripts.toSorted((a, b) => a.start - b.start)) {
    rest += `${source.slice(last, script.start)}\n`;
    last = script.end;
  }

  rest += source.slice(last);

  for (const [word] of rest.matchAll(/[A-Za-z_$][\w$]*(?:-[\w$]+)*/g)) {
    named.add(word);
    if (word.includes("-")) {
      const camel = camelize(word);
      named.add(camel).add(camel.charAt(0).toUpperCase() + camel.slice(1));
    }
  }

  const out = new Set(own);

  for (let changed = true; changed;) {
    changed = false;
    for (const node of out) {
      if (!listDeclaredNames(node).some((name) => named.has(name))) continue;
      out.delete(node);
      if (!node.local) collectReadNames(node, [], named);
      changed = true;
    }
  }

  return out;
}

function removeNodes(
  source: string,
  scripts: readonly Script[],
  removed: ReadonlySet<Node>,
): MagicString {
  const s = new MagicString(source);

  for (const script of scripts) {
    for (const statement of script.body) {
      if (removed.has(statement)) {
        s.remove(statement.start, statement.end);
        continue;
      }

      if (statement.type !== "ImportDeclaration") continue;

      const specifiers = statement.specifiers as Node[];
      const left = specifiers.filter((each) => !removed.has(each));
      if (left.length === specifiers.length) continue;

      if (left.length === 0) {
        s.overwrite(statement.start, statement.end, "");
        continue;
      }

      const types = left.every((each) => each.importKind === "type");
      const clause: string[] = [];
      const named: string[] = [];

      for (const each of left) {
        const text = source.slice(each.start, each.end);
        if (each.type !== "ImportSpecifier") clause.push(text);
        else named.push(types ? text.replace(/^type\s+/, "") : text);
      }

      if (named.length > 0) clause.push(`{ ${named.join(", ")} }`);

      const from = source.slice(statement.source.start, statement.end);
      s.overwrite(
        statement.start,
        statement.end,
        `import ${types ? "type " : ""}${clause.join(", ")} from ${from}`,
      );
    }
  }

  return s;
}

export function keepPart(
  source: string,
  scripts: readonly Script[],
  roots: readonly Node[],
  uses: Iterable<Node>,
): MagicString {
  const kept = new Set([...roots, ...uses]);
  const removed = new Set<Node>();

  for (const script of scripts) {
    for (const statement of script.body) {
      if (kept.has(statement)) continue;
      const specifiers =
        statement.type === "ImportDeclaration" ? (statement.specifiers as Node[]) : [];

      const left = specifiers.filter((each) => !kept.has(each));
      if (left.length === specifiers.length) removed.add(statement);
      else for (const each of left) removed.add(each);
    }
  }

  return removeNodes(source, scripts, removed);
}

export function removePart(
  source: string,
  scripts: readonly Script[],
  roots: readonly Node[],
  uses: Iterable<Node> = collectUses(scripts, roots).keys(),
): MagicString {
  const removed = findOnlyUsedBy(source, scripts, roots, uses);
  for (const root of roots) removed.add(root);

  return removeNodes(source, scripts, removed);
}

// For an inferred type, TypeScript names the map from `@vue/compiler-sfc`, which the package doesn't depend on.
export interface EditedCode {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
}

export function finishEdit(s: MagicString, file: string): EditedCode {
  return {
    code: s.toString(),
    map: s.generateMap({
      hires: "boundary",
      source: file,
      includeContent: true,
    }),
  };
}

export async function stripTypes(
  { code, map }: { code: string; map?: object },
  file: string,
  lang: string,
): Promise<{ code: string; map: unknown }> {
  if (!/^[cm]?tsx?$/.test(lang)) return { code, map };
  const out = await transformWithOxc(
    code,
    file,
    { lang: lang.endsWith("x") ? "tsx" : "ts", sourcemap: !!map },
    map,
  );

  return { code: out.code, map: out.map };
}
