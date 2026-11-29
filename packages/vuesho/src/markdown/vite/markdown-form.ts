import type { Plugin } from "vite";
import { finishEdit, parseFileScripts, removePart, type Node, type Script } from "../../vite/macro";

function findMarkdownForm(scripts: Script[]) {
  for (const script of scripts) {
    for (const statement of script.body) {
      // The options of the component that the statement gives, where Vue documents them: `defineOptions()` of
      // `<script setup>`, or `export default` of `<script>`, in `defineComponent()` or not.
      let options: Node | undefined;

      if (script.setup) {
        const call = statement.type === "ExpressionStatement" ? statement.expression : undefined;
        if (call?.type === "CallExpression" && call.callee.name === "defineOptions")
          options = call.arguments[0];
      } else if (statement.type === "ExportDefaultDeclaration") {
        const declaration = statement.declaration as Node;
        options =
          declaration.type === "CallExpression" && declaration.callee.name === "defineComponent"
            ? declaration.arguments[0]
            : declaration;
      }

      if (options?.type !== "ObjectExpression") continue;

      const properties = options.properties as Node[];
      const index = properties.findIndex(
        (item) =>
          item.type !== "SpreadElement" &&
          !item.computed &&
          (item.key.type === "Identifier" ? item.key.name : item.key.value) === "markdown",
      );
      if (index >= 0) {
        return { script, property: properties[index]!, next: properties[index + 1] };
      }
    }
  }
}

export const hasMarkdownForm = (scripts: Script[]) => findMarkdownForm(scripts) !== undefined;

/** A file whose script doesn't parse is left as it is, and Vue's compiler reports it. */
export function stripMarkdownForm(source: string, file: string) {
  const scripts = parseFileScripts(source, file)?.scripts;
  if (!scripts) return;
  const found = findMarkdownForm(scripts);
  if (!found) return;
  const { script, property, next } = found;
  const s = removePart(source, scripts, [property]);
  const end = next
    ? next.start
    : (/^\s*,/.exec(source.slice(property.end, script.end))?.[0].length ?? 0) + property.end;

  s.remove(property.start, end);

  return finishEdit(s, file);
}

/**
 * The Markdown form of a component runs on the server only, so the browser build leaves it out, with the imports only
 * it uses.
 */
export function markdownFormPlugin(): Plugin {
  return {
    name: "vuesho:markdown-form",
    enforce: "pre",
    transform: {
      filter: { id: /\.vue$/, code: { include: [/\bmarkdown\b/] } },
      handler(source, id) {
        if (this.environment.config.consumer === "client") return stripMarkdownForm(source, id);
      },
    },
  };
}
