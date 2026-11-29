import { createRequire } from "node:module";
import path from "node:path";
import MagicString from "magic-string";
import type * as TS from "typescript";
import type { Plugin as VitePlugin } from "vite";
import { createControlsReader, serializeControls } from "./controls";
import type { StoryPluginOptions } from "./plugin";
import { renderPropsTable } from "./props-table";

// The config of the site, with its plugins, is in the bundle of the server, where this module never runs, so it reads
// TypeScript's parser, which the controls read too, rather than Vue's compiler, whose CommonJS build Nitro can't bundle.
const require = createRequire(import.meta.url);

/** A module of JavaScript or TypeScript, with the language of its extension. */
const SCRIPT_FILE = /\.[cm]?([jt]sx?)$/;

/**
 * The transform of the build that makes the controls of each story of `defineStory()` from the types of its component,
 * as `<auto-story>` makes its own, and passes them to `defineStory()`.
 */
export function defineStoryTransform(options: StoryPluginOptions): VitePlugin {
  const readControls = createControlsReader(options.tsconfigPath, "storyPlugin()");
  /**
   * The modules of stories by the files their controls read. A component is a module that takes its own updates, so
   * an edit of it would leave the controls of its story as they were.
   */
  const stories = new Map<string, Set<string>>();

  return {
    name: "story:define-story",
    // Before Vite strips the types, so the position of an error is that of the file.
    enforce: "pre",
    transform: {
      filter: { id: { include: SCRIPT_FILE, exclude: /\/node_modules\// }, code: "defineStory" },
      handler(code, id) {
        const ts = require("typescript") as typeof TS;
        const lang = SCRIPT_FILE.exec(id)![1]!;
        const kind = { js: ts.ScriptKind.JS, jsx: ts.ScriptKind.JSX, ts: ts.ScriptKind.TS }[lang];
        const source = ts.createSourceFile(
          id,
          code,
          ts.ScriptTarget.Latest,
          true,
          kind ?? ts.ScriptKind.TSX,
        );

        // The local names of `defineStory`, and the other imports by their local names.
        const defineStoryNames = new Set<string>();
        const imports = new Map<string, { source: string; name: string }>();
        for (const statement of source.statements) {
          if (
            !ts.isImportDeclaration(statement) ||
            !ts.isStringLiteral(statement.moduleSpecifier)
          ) {
            continue;
          }

          const clause = statement.importClause;
          if (!clause || clause.isTypeOnly) continue;

          const from = statement.moduleSpecifier.text;
          if (clause.name) imports.set(clause.name.text, { source: from, name: "default" });
          if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;

          for (const element of clause.namedBindings.elements) {
            const name = (element.propertyName ?? element.name).text;
            if (from === "@vuesho/story/client" && name === "defineStory") {
              defineStoryNames.add(element.name.text);
            } else {
              imports.set(element.name.text, { source: from, name });
            }
          }
        }
        if (defineStoryNames.size === 0) return;

        const calls: TS.CallExpression[] = [];
        const visit = (node: TS.Node) => {
          const isCall =
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            defineStoryNames.has(node.expression.text);
          if (isCall) calls.push(node);

          ts.forEachChild(node, visit);
        };
        visit(source);

        const file = id.split("?")[0]!;
        const fail: (node: TS.Node, message: string) => never = (node, message) => {
          const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
          return this.error(
            `${path.relative(process.cwd(), file)}:${line + 1}:${character + 1}: ${message}`,
          );
        };

        const output = new MagicString(code);
        for (const call of calls) {
          const [component, storyOptions] = call.arguments;
          const imported = component && ts.isIdentifier(component) && imports.get(component.text);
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
            let ids = stories.get(watched);
            if (!ids) {
              ids = new Set();
              stories.set(watched, ids);
            }
            ids.add(id);
          }

          const generated = JSON.stringify({
            controls: serializeControls(controls),
            name: imported.name === "default" ? path.parse(imported.source).name : imported.name,
            table: renderPropsTable(controls.controls),
          });
          // Without options, `undefined` takes their place, which their default replaces.
          if (storyOptions) output.appendLeft(storyOptions.end, `, ${generated}`);
          else output.appendLeft(component!.end, `, undefined, ${generated}`);
        }

        return { code: output.toString(), map: output.generateMap({ hires: true, source: id }) };
      },
    },
    // An edit of a file that the controls of a story read updates the module of the story too.
    hotUpdate({ file, modules }) {
      const ids = stories.get(file);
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
