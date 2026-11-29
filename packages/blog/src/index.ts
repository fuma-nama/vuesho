/**
 * The blog of a site on the server. `blogPlugin()` gives the posts of content sources their layout, with their authors,
 * tags and the posts around them, and adds the index of the blog and the pages of its tags, which the theme of
 * `@vuesho/blog/theme` renders.
 *
 * @module
 */
export { blogPlugin, type BlogPluginOptions } from "./plugin";
export type { BlogPost } from "./types";
