import { walkIdentifiers } from "vue/compiler-sfc";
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

/** The query of the module of the options of a page's `definePage()`, for the server. */
export const PAGE_QUERY = "vuesho-page";

const USAGE = '`definePage({ data: { title: "About" } })`';

/** The scripts of a file that imports `definePage` of `vuesho/client`, with the import specifier of each local name. */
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

/**
 * Fails at a use of the macro other than `allowed`, the callee that the build compiles, since the build would leave it
 * in the module, where it fails only when it runs.
 */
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

/**
 * Finds the one call of a page, an object literal at the top level, and the imports it uses, since the call leaves the
 * component for a module of the server.
 */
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

  // The imports the call reads leave the component with it, and a statement of the file can't.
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

/**
 * Whether the call of a page has imports of its own, which only the call uses, so they are code of the server. Vite's
 * scan of dependencies reads the scripts of a file as written, so such a page is left out of it.
 */
export function hasServerImports(source: string, file: string): boolean {
  const read = readCall(source, file);
  const call = read?.call;
  if (!call || read.external) return false;

  return findOnlyUsedBy(source, read.scripts, [call.statement], call.uses).size > 0;
}

/**
 * The component of a page without the call, the import of the macro and the imports only the call uses, so the code
 * of the server stays out of the browser. `@vitejs/plugin-vue` compiles the component from this code, as it does with
 * the macro of Vue Router.
 */
export function stripDefinePage(source: string, file: string) {
  const read = readCall(source, file);
  if (!read) return;

  const { scripts, call, external } = read;
  const imports = [...read.macros.values()];
  // A block of another file can use any import, so the imports of the call stay with such a file.
  const roots = call ? [call.statement, ...imports] : imports;
  const s = removePart(source, scripts, roots, call && !external ? call.uses : []);

  return finishEdit(s, file);
}

/**
 * The module of the options of a page, for the server: the argument of its call and the imports it uses, without
 * types, and the Markdown form of its component as `markdown`.
 */
export async function generatePageOptionsModule(
  source: string,
  file: string,
): Promise<{ code: string; map: unknown }> {
  const read = readCall(source, file);
  const call = read?.call;
  // A page without `definePage()` is parsed for its Markdown form only.
  const parsed = read?.scripts ?? parseFileScripts(source, file)?.scripts;
  const form = parsed !== undefined && hasMarkdownForm(parsed);
  const component = `import _vuesho_page from ${JSON.stringify(file)};\n`;
  const markdown = `${JSON.stringify(FORM)}: _vuesho_page.markdown`;

  if (!call) {
    // Rollup reads a missing map as code that didn't move, which would map each line to the same line of the page.
    const code = form
      ? `${component}export default { ${markdown} };\n`
      : "export default undefined;\n";
    return { code, map: { mappings: "" } };
  }

  const { script, statement, options, uses } = call;
  const { scripts } = read!;

  // The module is the call, as an export of its options, with the imports it reads.
  const s = keepPart(source, scripts, [statement], uses);
  s.overwrite(
    statement.start,
    options.start,
    form ? "const _vuesho_options = " : "export default ",
  );

  s.overwrite(options.end, statement.end, ";");

  // The rest of the file, like its template, isn't code.
  let last = 0;

  for (const each of scripts.toSorted((a, b) => a.start - b.start)) {
    if (each.start > last) s.remove(last, each.start);
    last = each.end;
  }

  if (last < source.length) s.remove(last, source.length);

  if (form) {
    s.prepend(component);
    s.append(`export default { ..._vuesho_options, ${markdown} };\n`);
  }

  // The types go, as Vite's transform removes them from the script of the component.
  return stripTypes(finishEdit(s, file), file, script.lang);
}

/** A call outside the file of a page would fail only when it runs, without a position, so it fails when it compiles. */
export function checkNoDefinePage(source: string, file: string): void {
  const read = readScripts(source, file);
  if (!read) return;
  checkMacroUses(
    read,
    undefined,
    "`definePage()` is a macro of a custom page, compiled in the `.vue` files of the pages directory only (`src/pages`, without the files starting with `_`): call it in the file of the page.",
  );
}
