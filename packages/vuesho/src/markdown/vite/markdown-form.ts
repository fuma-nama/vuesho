import type { Plugin } from "vite";
import {
  createErrorAt,
  finishEdit,
  parseFileScripts,
  removePart,
  type Node,
  type Script,
} from "../../vite/macro";

const VALUE_TYPES = new Set([
  "StringLiteral",
  "NumericLiteral",
  "BooleanLiteral",
  "NullLiteral",
  "TemplateLiteral",
  "TaggedTemplateExpression",
  "ObjectExpression",
  "ArrayExpression",
]);

function findMarkdownForm(scripts: Script[], source: string, file: string) {
  let found: { script: Script; property: Node; next: Node | undefined } | undefined;

  for (const script of scripts) {
    for (const statement of script.body) {
      let options: Node | undefined;

      if (script.setup) {
        const call = statement.type === "ExpressionStatement" ? statement.expression : undefined;
        if (call?.type === "CallExpression" && call.callee.name === "defineOptions") {
          options = call.arguments[0];
        }
      } else if (statement.type === "ExportDefaultDeclaration") {
        const declaration = statement.declaration as Node;
        options =
          declaration.type === "CallExpression" && declaration.callee.name === "defineComponent"
            ? declaration.arguments[0]
            : declaration;
      }

      if (options?.type !== "ObjectExpression") continue;

      const properties = options.properties as Node[];
      for (const [index, property] of properties.entries()) {
        const isForm =
          property.type !== "SpreadElement" &&
          !property.computed &&
          (property.key.type === "Identifier" ? property.key.name : property.key.value) ===
            "markdown";
        if (!isForm) continue;

        if (found) {
          throw createErrorAt(
            file,
            source,
            property.start,
            "a component has one Markdown form: keep one `markdown` option.",
          );
        }

        const { value } = property;
        if (
          value &&
          (VALUE_TYPES.has(value.type) ||
            (value.type === "Identifier" && value.name === "undefined"))
        ) {
          throw createErrorAt(
            file,
            source,
            value.start,
            'the `markdown` option of a component isn\'t a function: write a function that returns its Markdown, like `markdown: () => "Text."`, or remove it.',
          );
        }

        found = { script, property, next: properties[index + 1] };
      }
    }
  }

  return found;
}

export const hasMarkdownForm = (scripts: Script[], source: string, file: string) =>
  findMarkdownForm(scripts, source, file) !== undefined;

export function stripMarkdownForm(source: string, file: string) {
  const scripts = parseFileScripts(source, file)?.scripts;
  if (!scripts) return;
  const found = findMarkdownForm(scripts, source, file);
  if (!found) return;
  const { script, property, next } = found;
  const s = removePart(source, scripts, [property]);
  const end = next
    ? next.start
    : (/^\s*,/.exec(source.slice(property.end, script.end))?.[0].length ?? 0) + property.end;

  s.remove(property.start, end);

  return finishEdit(s, file);
}

export function markdownFormPlugin(): Plugin {
  return {
    name: "vuesho:markdown-form",
    enforce: "pre",
    transform: {
      filter: { id: /\.vue$/, code: { include: [/\bmarkdown\b/] } },
      handler(source, id) {
        if (this.environment.config.consumer === "client") return stripMarkdownForm(source, id);

        const scripts = parseFileScripts(source, id)?.scripts;
        if (scripts) findMarkdownForm(scripts, source, id);
      },
    },
  };
}
