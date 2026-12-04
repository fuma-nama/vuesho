import type { AppShape, Plugin } from "vuesho/config";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";

export interface StoryPluginOptions {
  /**
   * The `tsconfig.json` to read component types with, relative to the working directory, like `tsconfig.app.json` in a
   * project whose `tsconfig.json` only references others.
   *
   * @defaultValue "tsconfig.json", or the options of a new Vite project without one
   */
  tsconfigPath?: string;
}

/** Declares the keys of the texts of the panel, which `ui.translations` of the site translates. */
type StoryPluginTypes = { translations: keyof Translations };

/**
 * Renders `<auto-story>` of every page of Markdown as `Story`, which it gives the pages: a live preview of a component,
 * with controls made from the types of its props when the page compiles. A story of `defineStory()` gets its controls
 * from the same types when the build compiles its module. The texts and the classes of the panel join those of the site.
 */
export function storyPlugin<C extends AppShape>(
  options: StoryPluginOptions = {},
): Plugin<C, StoryPluginTypes> {
  return {
    name: "story",
    stylesheet: "@vuesho/story/css/story.css",
    components: { Story: "@vuesho/story/client" },
    translations: packs,
    async markdown() {
      const { autoStory } = await import("./auto-story");
      return { markdownItPlugins: [[autoStory, options]] };
    },
    async vitePlugins() {
      const { defineStoryTransform } = await import("./define-story-transform");
      return defineStoryTransform(options);
    },
  };
}
