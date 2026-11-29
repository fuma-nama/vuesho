import path from "node:path";
import type * as TS from "typescript";
import { isPageFile, toRoutePath } from "../routes/paths";
import { toPosixPath } from "../site/file-path";

// The types that `vuesho/type-check` gives a custom page in Vue's language tools: the path of its file as a route to its
// `definePage()` and `usePage()`, which type its params by it.

/**
 * Where the route of a custom page, a `.vue` file of `pagesDir` like `blog/[slug].vue`, goes in its calls of
 * `definePage()` and `usePage()`, as code to insert at an offset of a block, in order, or nothing for another file. The
 * route is the type argument after the site's. JavaScript has no type arguments, so there the function is cast to the
 * one that has them.
 */
export function findRouteTypes(
  ts: typeof TS,
  pagesDir: string,
  fileName: string,
  blocks: { name: string; ast: TS.SourceFile }[],
  typed: boolean,
): { block: string; offset: number; text: string }[] | undefined {
  const relative = toPosixPath(path.relative(pagesDir, fileName));
  if (relative.startsWith("../") || !isPageFile(relative)) return;

  // The local names of `definePage()` and `usePage()` of `vuesho/client` in the blocks, by the names the module exports
  // them by, under whatever names the blocks import them.
  const names = new Map<string, string>();

  for (const { ast } of blocks) {
    for (const statement of ast.statements) {
      if (statement.kind !== ts.SyntaxKind.ImportDeclaration) continue;
      const { moduleSpecifier, importClause } = statement as TS.ImportDeclaration;
      const bindings = importClause?.namedBindings;
      if (
        (moduleSpecifier as TS.StringLiteral).text !== "vuesho/client" ||
        importClause?.isTypeOnly
      )
        continue;
      if (bindings?.kind !== ts.SyntaxKind.NamedImports) continue;

      for (const element of (bindings as TS.NamedImports).elements) {
        // The compiler's identifiers have no `text`, which only the API of the language service adds.
        const name = element.propertyName ?? element.name;
        const imported = name.kind === ts.SyntaxKind.Identifier ? ts.idText(name) : name.text;
        if (!element.isTypeOnly && (imported === "definePage" || imported === "usePage"))
          names.set(ts.idText(element.name), imported);
      }
    }
  }

  const literal = JSON.stringify(toRoutePath(relative));
  const out: { block: string; offset: number; text: string }[] = [];

  const visit = (block: (typeof blocks)[number], node: TS.Node): void => {
    const { expression: callee, typeArguments: args } = node as TS.CallExpression;
    const name =
      node.kind === ts.SyntaxKind.CallExpression &&
      callee.kind === ts.SyntaxKind.Identifier &&
      names.get(ts.idText(callee as TS.Identifier));

    if (name) {
      if (!typed) {
        let start = callee.pos;
        while (/\s/.test(block.ast.text[start] ?? "")) start++;

        const type = `typeof import("vuesho/client").${name}<never, ${literal}>`;

        out.push({ block: block.name, offset: callee.end, text: ")" });
        out.push({ block: block.name, offset: start, text: `/** @type {${type}} */ (` });
      } else if (!args) {
        out.push({ block: block.name, offset: callee.end, text: `<never, ${literal}>` });
      } else if (args.length === 1) {
        out.push({ block: block.name, offset: args.end, text: `, ${literal}` });
      }
    }

    ts.forEachChild(node, (child) => visit(block, child));
  };

  if (names.size > 0) for (const block of blocks) visit(block, block.ast);
  return out;
}
