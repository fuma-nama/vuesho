import { type MagicString, walkIdentifiers } from "vue/compiler-sfc";
import { hasMarkdownForm } from "../markdown/vite/markdown-form";
import { FORM } from "../routes/routes";
import {
  finishEdit,
  createErrorAt,
  findOnlyUsedBy,
  keepPart,
  parseFileScripts,
  removePart,
  collectUses,
  collectValueImports,
  stripTypes,
  type Node,
  type Script,
} from "../vite/macro";

export const PAGE_QUERY = "vuesho-page";

const USAGE = '`definePage({ data: { title: "About" } })`';

function readScripts(source: string, file: string) {
  if (!source.includes("definePage") || !source.includes("vuesho/client")) return;

  const read = parseFileScripts(source, file);
  if (!read) return;

  const macros = new Map<string, Node>();
  for (const { from, imported, local, specifier } of collectValueImports(read.scripts)) {
    if (from === "vuesho/client" && imported === "definePage") macros.set(local, specifier);
  }

  return macros.size > 0 ? { ...read, source, file, macros } : undefined;
}

function checkMacroUses(
  { source, file, scripts, macros }: NonNullable<ReturnType<typeof readScripts>>,
  allowed: Node | undefined,
  message: string,
): void {
  for (const script of scripts) {
    for (const statement of script.body) {
      if (statement.type === "ImportDeclaration") continue;
      walkIdentifiers(statement as never, (identifier) => {
        if (macros.has(identifier.name) && identifier !== allowed) {
          throw createErrorAt(file, source, identifier.start!, message);
        }
      });
    }
  }
}

function readCall(source: string, file: string) {
  const read = readScripts(source, file);
  if (!read) return;

  const { scripts, macros } = read;
  let call: { script: Script; statement: Node; options: Node } | undefined;

  for (const script of scripts) {
    for (const statement of script.body) {
      const { expression } = statement;
      if (statement.type !== "ExpressionStatement" || !macros.has(expression.callee?.name)) {
        continue;
      }

      if (call) {
        throw createErrorAt(
          file,
          source,
          statement.start,
          "a page has one `definePage()`: write the options of both calls in one.",
        );
      }

      const [options, ...rest] = expression.arguments as Node[];
      if (options?.type !== "ObjectExpression" || rest.length > 0) {
        throw createErrorAt(
          file,
          source,
          expression.start,
          `\`definePage()\` takes the options of the page as one object literal, like ${USAGE}.`,
        );
      }

      call = { script, statement, options };
    }
  }

  checkMacroUses(
    read,
    call?.statement.expression.callee,
    `\`definePage()\` is a macro, compiled out of the page: call it once, as a statement at the top level of \`<script setup>\` or \`<script>\`, like ${USAGE}.`,
  );
  if (!call) return { ...read, call };

  const uses: Node[] = [];

  for (const [node, identifier] of collectUses(scripts, [call.options])) {
    if (node.local) {
      uses.push(node);
      continue;
    }

    const { name } = identifier;
    throw createErrorAt(
      file,
      source,
      identifier.start,
      `\`definePage()\` is compiled out of the component, into a module of the server, so it can't use \`${name}\`, which this file declares. Import \`${name}\` from another file, or declare it inside \`definePage()\`.`,
    );
  }

  return { ...read, call: { ...call, uses } };
}

export function hasServerImports(source: string, file: string): boolean {
  const read = readCall(source, file);
  const call = read?.call;
  if (!call || read.external) return false;

  return findOnlyUsedBy(source, read.scripts, [call.statement], call.uses).size > 0;
}

export function stripDefinePage(source: string, file: string) {
  const read = readCall(source, file);
  if (!read) return;

  const { scripts, call, external } = read;
  const imports = [...read.macros.values()];
  const roots = call ? [call.statement, ...imports] : imports;
  const s = removePart(source, scripts, roots, call && !external ? call.uses : []);

  return finishEdit(s, file);
}

export async function generatePageOptionsModule(
  source: string,
  file: string,
  { dev }: { dev: boolean },
): Promise<{ code: string; map: unknown }> {
  const read = readCall(source, file);
  const call = read?.call;
  const parsed = read?.scripts ?? parseFileScripts(source, file)?.scripts;
  const form = parsed !== undefined && hasMarkdownForm(parsed, source, file);
  const formProperty = `${JSON.stringify(FORM)}: () => import(${JSON.stringify(file)}).then((mod) => mod.default.markdown)`;

  if (!call) {
    // Rollup reads a missing map as code that didn't move, which would map each line to the same line of the page.
    const options = form ? `{ ${formProperty} }` : "undefined";
    return {
      code: `export default ${options};\nexport const imports = [];\n`,
      map: { mappings: "" },
    };
  }

  const { script, statement, options, uses } = call;
  const { scripts } = read!;

  const s = keepPart(source, scripts, [statement], uses);
  s.overwrite(
    statement.start,
    options.start,
    form ? "const _vuesho_options = " : "export default ",
  );

  s.overwrite(options.end, statement.end, ";");

  removeOutsideScripts(s, scripts, source.length);

  const imported = new Set<string>();
  if (dev) {
    for (const { specifier, from } of collectValueImports(scripts)) {
      if (uses.includes(specifier)) imported.add(from);
    }
  }

  const names: string[] = [];
  for (const from of imported) {
    const name = `_vuesho_import${names.length}`;
    s.prepend(`import * as ${name} from ${JSON.stringify(from)};\n`);
    names.push(name);
  }

  if (form) s.append(`export default { ..._vuesho_options, ${formProperty} };\n`);
  s.append(
    `const _vuesho_imports = [${names.join(", ")}];\nexport { _vuesho_imports as imports };\n`,
  );

  return stripTypes(finishEdit(s, file), file, script.lang);
}

function removeOutsideScripts(s: MagicString, scripts: readonly Script[], length: number): void {
  let last = 0;

  for (const each of scripts.toSorted((a, b) => a.start - b.start)) {
    if (each.start > last) s.remove(last, each.start);
    last = each.end;
  }

  if (last < length) s.remove(last, length);
}

export function checkNoDefinePage(source: string, file: string): void {
  const read = readScripts(source, file);
  if (!read) return;
  checkMacroUses(
    read,
    undefined,
    "`definePage()` is a macro of a custom page, compiled in the `.vue` files of the pages directory only (`src/pages`, without the files starting with `_`): call it in the file of the page.",
  );
}
