/**
 * The components of stories: `Story` of `<auto-story>`, which `storyPlugin()` gives the pages, and `defineStory()`,
 * which makes a story a component of its own.
 *
 * @module
 */
// A port of `src/client` and `src/provider.tsx` of `@fumadocs/story`.
export { default as Story } from "./Story.vue";
export { defineStory } from "./define-story";
