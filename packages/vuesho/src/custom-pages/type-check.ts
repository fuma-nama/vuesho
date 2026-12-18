import path from "node:path";
import type { VueCodegenFile, VueCodegenWriters } from "@vue/content-mapper";
import { isPageFile, PAGES_DIR, toRoutePath } from "../routes/paths";
import { toPosixPath } from "../site/file-path";

/** Gives `definePage()` and `usePage()` of `vuesho/client` in a custom page the route of its file. */
export function rewriteRouteTypes(
  { ts, ir, fileName }: VueCodegenFile,
  projectDirectory: string,
  writers: VueCodegenWriters,
): void {
  const relative = toPosixPath(path.relative(path.join(projectDirectory, PAGES_DIR), fileName));
  if (relative.startsWith("../") || !isPageFile(relative)) return;
  const route = JSON.stringify(toRoutePath(relative));

  for (const [block, writer] of [
    [ir.script, writers.script],
    [ir.scriptSetup, writers.scriptSetup],
  ] as const) {
    if (!block || !writer) continue;
    const typed = block.lang.startsWith("ts");
    const names = new Map<string, string>();

    for (const statement of block.ast.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      const { moduleSpecifier, importClause } = statement;
      const bindings = importClause?.namedBindings;
      const fromClient =
        ts.isStringLiteral(moduleSpecifier) && moduleSpecifier.text === "vuesho/client";
      if (!fromClient || importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      if (!bindings || !ts.isNamedImports(bindings)) continue;

      for (const element of bindings.elements) {
        const imported = (element.propertyName ?? element.name).text;
        if (!element.isTypeOnly && (imported === "definePage" || imported === "usePage")) {
          names.set(element.name.text, imported);
        }
      }
    }
    if (names.size === 0) continue;

    block.ast.forEachChild(function visit(node) {
      const name =
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        names.get(node.expression.text);

      if (name && ts.isCallExpression(node)) {
        const { expression: callee, typeArguments: args } = node;
        if (!typed) {
          const type = `typeof import("vuesho/client").${name}<never, ${route}>`;
          writer.insertBefore(callee.getStart(block.ast), `/** @type {${type}} */ (`);
          writer.insertAfter(callee.end, ")");
        } else if (!args) writer.insertAfter(callee.end, `<never, ${route}>`);
        else if (args.length === 1) writer.insertAfter(args.end, `, ${route}`);
      }

      node.forEachChild(visit);
    });
  }
}
