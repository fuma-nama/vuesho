import { createRequire } from "node:module";
import type { CallExpression, Node, ObjectLiteralElementLike } from "typescript/ast";
import type * as CompilerSfc from "vue/compiler-sfc";
import type { Project } from "./project";
import { loadTypeScript } from "./typescript";

const require = createRequire(import.meta.url);

/**
 * The defaults that `<script setup>` of a Vue file gives its props, by name: the options of `withDefaults()` and the
 * defaults of a destructure of `defineProps()`. They are read from the file's own code, which the type of the
 * component doesn't hold.
 */
export function readScriptSetupDefaults(
  project: Project,
  file: string,
  source: string,
): Map<string, string> {
  const defaults = new Map<string, string>();
  // Required on first use, as TypeScript is (`./typescript.ts`).
  const { parse } = require("vue/compiler-sfc") as typeof CompilerSfc;
  const block = parse(source, { filename: file }).descriptor.scriptSetup;
  if (!block) return defaults;

  const { isObjectBindingPattern, isObjectLiteralExpression, isVariableDeclaration } =
    loadTypeScript();
  return project.parse(`${file}.${block.lang ?? "js"}`, block.content, (sourceFile) => {
    function visit(node: Node) {
      if (isMacroCall(node, "withDefaults")) {
        const [, options] = node.arguments;
        if (options && isObjectLiteralExpression(options)) {
          for (const member of options.properties) {
            const value = readDefaultOption(member);
            if (value) defaults.set(value.name, value.text);
          }
        }
      } else if (
        isVariableDeclaration(node) &&
        isObjectBindingPattern(node.name) &&
        node.initializer &&
        isMacroCall(node.initializer, "defineProps")
      ) {
        for (const element of node.name.elements) {
          const key = element.propertyName ?? element.name;
          if (!key || !element.initializer) continue;
          defaults.set(key.getText(), element.initializer.getText());
        }
      }
      node.forEachChild(visit);
    }

    sourceFile.forEachChild(visit);
    return defaults;
  });
}

/** The `default` of the runtime options of a prop, like `count: { type: Number, default: 1 }`. */
export function readRuntimeDefault(declaration: Node | undefined): string | undefined {
  const { isObjectLiteralExpression, isPropertyAssignment } = loadTypeScript();
  if (!declaration || !isPropertyAssignment(declaration)) return;
  if (!isObjectLiteralExpression(declaration.initializer)) return;

  for (const option of declaration.initializer.properties) {
    const value = readDefaultOption(option);
    if (value?.name === "default") return value.text;
  }
}

function isMacroCall(node: Node, name: string): node is CallExpression {
  const { isCallExpression, isIdentifier } = loadTypeScript();
  return isCallExpression(node) && isIdentifier(node.expression) && node.expression.text === name;
}

/**
 * The name of an option and the value it gives: the expression a function returns, when it is its body or its single
 * `return`, or else the option as written, as `vue-component-meta` reads it (`resolveDefaultOptionExpression()`).
 */
function readDefaultOption(
  member: ObjectLiteralElementLike,
): { name: string; text: string } | undefined {
  const {
    isArrowFunction,
    isBlock,
    isFunctionExpression,
    isMethodDeclaration,
    isPropertyAssignment,
    isReturnStatement,
  } = loadTypeScript();
  if (!isPropertyAssignment(member) && !isMethodDeclaration(member)) return;

  const name = member.name.getText();
  const value = isPropertyAssignment(member) ? member.initializer : member;
  if (isArrowFunction(value) || isFunctionExpression(value) || isMethodDeclaration(value)) {
    const { body } = value;
    if (body && !isBlock(body)) return { name, text: body.getText() };
    const [statement, ...rest] = body?.statements ?? [];
    if (statement && rest.length === 0 && isReturnStatement(statement) && statement.expression) {
      return { name, text: statement.expression.getText() };
    }
  }

  return { name, text: value.getText() };
}
