import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";

type Node = ESTree.Node;

const DECLARATIONS = new Set([
  "ImportDeclaration",
  "ExportNamedDeclaration",
  "ExportDefaultDeclaration",
  "ExportAllDeclaration",
  "VariableDeclaration",
  "FunctionDeclaration",
  "ClassDeclaration",
  "TSTypeAliasDeclaration",
  "TSInterfaceDeclaration",
  "TSEnumDeclaration",
  "TSModuleDeclaration",
  "TSGlobalDeclaration",
  "TSImportEqualsDeclaration",
  "TSExportAssignment",
  "TSNamespaceExportDeclaration",
  "EmptyStatement",
]);

const BROWSER_GLOBALS = new Set([
  "window",
  "document",
  "navigator",
  "location",
  "history",
  "localStorage",
  "sessionStorage",
  "matchMedia",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "IntersectionObserver",
  "ResizeObserver",
  "MutationObserver",
  "customElements",
]);

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

function isInFunction(node: Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (FUNCTIONS.has(parent.type)) return true;
  }
  return false;
}

function isTypeofOperand(node: Node): boolean {
  const parent = node.parent;
  return parent?.type === "UnaryExpression" && parent.operator === "typeof";
}

function isTypeReference(node: Node): boolean {
  const type = node.parent?.type;
  return type === "TSTypeReference" || type === "TSQualifiedName" || type === "TSTypeQuery";
}

function isDeclaredPropertyAssignment(statement: ESTree.Statement, declared: Set<string>): boolean {
  if (statement.type !== "ExpressionStatement") return false;
  const expression = statement.expression;
  if (expression.type !== "AssignmentExpression" || expression.left.type !== "MemberExpression") {
    return false;
  }
  const object = expression.left.object;
  return object.type === "Identifier" && declared.has(object.name);
}

function getDeclaredNames(program: ESTree.Program): Set<string> {
  const names = new Set<string>();
  for (const statement of program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (!declaration) continue;
    if (declaration.type === "VariableDeclaration") {
      for (const { id } of declaration.declarations) {
        if (id.type === "Identifier") names.add(id.name);
      }
    } else if (
      (declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration") &&
      declaration.id
    ) {
      names.add(declaration.id.name);
    }
  }
  return names;
}

const noTopLevelSideEffects = defineRule({
  meta: { type: "problem", docs: { description: "A module only declares at its top level." } },
  create(context) {
    const isComponentSetup = context.filename.endsWith(".vue");
    if (isComponentSetup) return {};
    return {
      Program(program: ESTree.Program) {
        const declared = getDeclaredNames(program);
        for (const statement of program.body) {
          if (DECLARATIONS.has(statement.type)) continue;
          if (statement.type === "ExpressionStatement" && statement.directive) continue;
          if (isDeclaredPropertyAssignment(statement, declared)) continue;
          context.report({
            node: statement,
            message:
              "A module runs on the server too, so it has no side effect at its top level. Move this into a function that its users call.",
          });
        }
      },
    };
  },
});

const noTopLevelBrowserGlobals = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Browser globals are read only inside functions." },
  },
  create(context) {
    return {
      "Program:exit"(program: ESTree.Program) {
        const scope = context.sourceCode.getScope(program);
        for (const reference of scope.through) {
          const node = reference.identifier;
          if (!BROWSER_GLOBALS.has(reference.identifier.name)) continue;
          if (isInFunction(node) || isTypeofOperand(node) || isTypeReference(node)) continue;
          context.report({
            node,
            message: `\`${reference.identifier.name}\` exists only in the browser, while this runs on the server too. Read it in \`onMounted()\` or an event handler.`,
          });
        }
      },
    };
  },
});

function getComponentFolder(from: string, target: string): string | undefined {
  let found: string | undefined;
  for (let dir = path.dirname(target); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (from.startsWith(dir + path.sep)) break;
    if (existsSync(path.join(dir, "index.ts"))) found = dir;
  }
  return found;
}

function isFolder(file: string): boolean {
  return existsSync(file) && statSync(file).isDirectory();
}

const uiFolderImports = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "A UI module imports a folder, not a file inside it." },
  },
  create(context) {
    const from = context.filename;
    function check(source: ESTree.StringLiteral | null | undefined) {
      if (!source || !source.value.startsWith(".")) return;
      const target = path.resolve(path.dirname(from), source.value);
      if (isFolder(target)) return;
      const folder = getComponentFolder(from, target);
      if (!folder) return;
      const specifier = path.relative(path.dirname(from), folder);
      context.report({
        node: source,
        message: `Import the folder \`${specifier.startsWith(".") ? specifier : `./${specifier}`}\`, which exports this module through its \`index.ts\`.`,
      });
    }
    return {
      ImportDeclaration: (node: ESTree.ImportDeclaration) => check(node.source),
      ExportNamedDeclaration: (node: ESTree.ExportNamedDeclaration) => check(node.source),
      ExportAllDeclaration: (node: ESTree.ExportAllDeclaration) => check(node.source),
      ImportExpression(node: ESTree.ImportExpression) {
        if (node.source.type === "Literal" && typeof node.source.value === "string") {
          check(node.source as ESTree.StringLiteral);
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "vuesho" },
  rules: {
    "no-top-level-side-effects": noTopLevelSideEffects,
    "no-top-level-browser-globals": noTopLevelBrowserGlobals,
    "ui-folder-imports": uiFolderImports,
  },
});
