import path from "node:path";
import type { MarkdownIt, Token } from "markdown-it";
import {
  diagnose,
  importBinding,
  replaceElements,
  readTagAttributes,
  createVueElement,
  type MarkdownEnv,
} from "vuesho/markdown";
import { createControlsReader, serializeControls } from "./controls";
import type { StoryPluginOptions } from "./plugin";
import { renderPropsTable } from "./props-table";

// A story in a page is the element `<auto-story>`, which reads the props of the component when the page compiles, as
// `<auto-type-table>` of `@vuesho/typescript` reads a type. Outside Markdown, a story of `defineStory()` gets its
// controls from `define-story-transform.ts`, which finds it by its import.
const TAG_NAME = "auto-story";
// The attributes the build reads, which are text, so a bound one fails.
const BUILD_ATTRIBUTES = new Set(["path", "name"]);
/** The name of the prop that an attribute binds, like `path` of `:path` or `v-bind:path`. */
const BOUND_ATTRIBUTE = /^(?::|v-bind:|\.)([^.[\]]+)/;

/**
 * `<auto-story>` of a page, as a plugin of markdown-it: `Story` of the components of the pages, with the export `name` of
 * the module `path` as its component, and the controls of its props and slots, made from their types when the page compiles.
 */
export function autoStory(md: MarkdownIt, options: StoryPluginOptions = {}): void {
  const readControls = createControlsReader(options.tsconfigPath, "storyPlugin()");

  // The rule runs after the inline rules, so before the include, where `env.file` is the included file whose paths it
  // resolves.
  md.core.ruler.after("inline", "auto_story", (state) => {
    // The tokens of `Story` for an element, or none after a problem that it reports.
    state.tokens = replaceElements(state.tokens, TAG_NAME, (tag): Token[] => {
      const env = state.env as MarkdownEnv;
      const report = (message: string) => diagnose(state, tag, "E-AUTO-STORY", message);

      // The module and the export of the component, which the build reads, and the attributes `Story` receives.
      const component: { path?: string; name?: string } = {};
      const attributes: Record<string, string | null> = {};
      for (const { name, value } of readTagAttributes(tag) ?? []) {
        if (BUILD_ATTRIBUTES.has(name)) {
          component[name as "path"] = value ?? "";
          continue;
        }

        const bound = BOUND_ATTRIBUTE.exec(name)?.[1];
        if (bound && BUILD_ATTRIBUTES.has(bound)) {
          report(
            `\`${name}\` of \`<${TAG_NAME}>\` is bound: write \`${bound}\` as text, since the build reads it before the page runs.`,
          );
          return [];
        }
        attributes[name] = value;
      }

      if (!component.path) {
        report(
          `\`<${TAG_NAME}>\` has no \`path\`: give it the module of the component, like \`path="./Button.vue"\`.`,
        );
        return [];
      }

      let controls: ReturnType<typeof readControls>;
      try {
        controls = readControls(component.path, component.name ?? "default", env.file);
      } catch (error) {
        report(
          `\`<${TAG_NAME}>\` fails: ${error instanceof Error ? error.message : String(error)}`,
        );
        return [];
      }

      env.dependencies.push(...controls.files);
      attributes[":component"] = importBinding(state, tag, component.path, component.name);
      attributes.generated = serializeControls(controls);

      const exportName =
        component.name && component.name !== "default" ? component.name : undefined;
      const title = attributes["display-name"] ?? exportName ?? path.parse(component.path).name;
      return [
        createVueElement(state, "Story", attributes, 1, tag, {
          markdown: `**${title}**\n\n${renderPropsTable(controls.controls)}`,
        }),
        createVueElement(state, "Story", {}, -1, tag),
      ];
    });
  });
}
