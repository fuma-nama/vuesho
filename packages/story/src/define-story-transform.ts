import path from "node:path";
import MagicString from "magic-string";
import type { ESTree, Plugin as VitePlugin } from "vite";
import { createControlsReader, serializeControls } from "./controls";
import type { StoryPluginOptions } from "./plugin";
import { renderPropsTable } from "./props-table";

const SCRIPT_FILE = /\.[cm]?([jt]sx?)$/;

function findCalls(node: unknown, names: Set<string>, calls: ESTree.CallExpression[]) {
  if (typeof node !== "object" || node === null) return;

  const { type, callee } = node as Partial<ESTree.CallExpression>;
  if (type === "CallExpression" && callee?.type === "Identifier" && names.has(callee.name)) {
    calls.push(node as ESTree.CallExpression);
  }

  for (const value of Object.values(node)) findCalls(value, names, calls);
}

export function defineStoryTransform(options: StoryPluginOptions): VitePlugin {
  const readControls = createControlsReader(options.tsconfigPath, "storyPlugin()");
  const storiesByControlsFile = new Map<string, Set<string>>();

  return {
    name: "story:define-story",
    enforce: "pre",
    transform: {
      filter: { id: { include: SCRIPT_FILE, exclude: /\/node_modules\// }, code: "defineStory" },
      handler(code, id) {
        const lang = SCRIPT_FILE.exec(id)![1] as "js" | "jsx" | "ts" | "tsx";
        const program = this.parse(code, { lang });

        const defineStoryNames = new Set<string>();
        const imports = new Map<string, { source: string; name: string }>();
        for (const statement of program.body) {
          if (statement.type !== "ImportDeclaration" || statement.importKind === "type") continue;

          const from = statement.source.value;
          for (const specifier of statement.specifiers) {
            if (specifier.type === "ImportNamespaceSpecifier") continue;
            if (specifier.type === "ImportDefaultSpecifier") {
              imports.set(specifier.local.name, { source: from, name: "default" });
              continue;
            }
            if (specifier.importKind === "type") continue;

            const { imported } = specifier;
            const name = imported.type === "Identifier" ? imported.name : String(imported.value);
            if (from === "@vuesho/story/client" && name === "defineStory") {
              defineStoryNames.add(specifier.local.name);
            } else {
              imports.set(specifier.local.name, { source: from, name });
            }
          }
        }
        if (defineStoryNames.size === 0) return;

        const calls: ESTree.CallExpression[] = [];
        findCalls(program, defineStoryNames, calls);

        const file = id.split("?")[0]!;
        const fail: (node: ESTree.Node, message: string) => never = (node, message) => {
          const before = code.slice(0, node.start);
          const line = before.split("\n").length;
          const column = node.start - before.lastIndexOf("\n");
          return this.error(`${path.relative(process.cwd(), file)}:${line}:${column}: ${message}`);
        };

        const output = new MagicString(code);
        for (const call of calls) {
          const [component, storyOptions] = call.arguments;
          const imported = component?.type === "Identifier" && imports.get(component.name);
          if (!imported) {
            fail(
              component ?? call,
              'The component of `defineStory()` isn\'t an imported name, whose types the build reads: import the component, like `import Button from "./Button.vue"`, and pass it, like `defineStory(Button, { ... })`.',
            );
          }

          let controls: ReturnType<typeof readControls>;
          try {
            controls = readControls(imported.source, imported.name, file);
          } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            fail(component!, `\`defineStory()\` fails: ${reason}`);
          }

          for (const watched of controls.files) {
            this.addWatchFile(watched);
            let ids = storiesByControlsFile.get(watched);
            if (!ids) {
              ids = new Set();
              storiesByControlsFile.set(watched, ids);
            }
            ids.add(id);
          }

          const generated = JSON.stringify({
            controls: serializeControls(controls),
            name: imported.name === "default" ? path.parse(imported.source).name : imported.name,
            table: renderPropsTable(controls.controls),
          });
          if (storyOptions) output.appendLeft(storyOptions.end, `, ${generated}`);
          else output.appendLeft(component!.end, `, undefined, ${generated}`);
        }

        return { code: output.toString(), map: output.generateMap({ hires: true, source: id }) };
      },
    },
    // A component accepts its own updates, so an edit of it would leave the controls of its stories as they were.
    hotUpdate({ file, modules }) {
      const ids = storiesByControlsFile.get(file);
      if (!ids) return;

      const updated = [...modules];
      for (const id of ids) {
        const story = this.environment.moduleGraph.getModuleById(id);
        if (story && !updated.includes(story)) updated.push(story);
      }

      return updated;
    },
  };
}
