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

const TAG_NAME = "auto-story";
const BUILD_ATTRIBUTES = new Set(["path", "name"]);
const BOUND_ATTRIBUTE = /^(?::|v-bind:|\.)([^.[\]]+)/;

export function autoStory(md: MarkdownIt, options: StoryPluginOptions = {}): void {
  const readControls = createControlsReader(options.tsconfigPath, "storyPlugin()");

  // The rule runs after the inline rules, so before the include, where `env.file` is the included file whose paths it
  // resolves.
  md.core.ruler.after("inline", "auto_story", (state) => {
    state.tokens = replaceElements(state.tokens, TAG_NAME, (tag): Token[] => {
      const env = state.env as MarkdownEnv;
      const report = (message: string) => diagnose(state, tag, "E-AUTO-STORY", message);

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
