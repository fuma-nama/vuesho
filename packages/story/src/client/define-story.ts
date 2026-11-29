import { defineComponent, h, type Component } from "vue";
// `vuesho/client` declares the `markdown` option of a component.
import type {} from "vuesho/client";
import Story from "./Story.vue";
import type { GeneratedStory, StoryProps } from "./types";

/**
 * A story as a component, which renders `Story` with `component` and `options`, for a page that `<auto-story>` can't
 * reach, like a custom page. Its Markdown form is the table of the component's props.
 * `storyPlugin()` passes `generated`, the controls it makes from the types of the component when the build compiles the
 * module of the call.
 */
export function defineStory(
  component: Component,
  options: Omit<StoryProps, "component" | "generated"> = {},
  generated?: GeneratedStory,
) {
  if (!generated) {
    const name = options.displayName ?? (component as { __name?: string }).__name;
    throw new Error(
      `\`defineStory()\`${name ? ` of \`${name}\`` : ""} has no controls, which \`storyPlugin()\` of \`@vuesho/story\` makes from the types of the component when the build compiles the call: add \`storyPlugin()\` to the plugins of the site, and import \`defineStory\` from \`@vuesho/story/client\`.`,
    );
  }

  const title = options.displayName ?? generated.name;
  return defineComponent({
    markdown: () => `**${title}**\n\n${generated.table}`,
    setup(_, { slots }) {
      return () => h(Story, { ...options, component, generated: generated.controls }, slots);
    },
  });
}
