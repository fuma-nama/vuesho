import type { PluginTheme } from "vuesho/client";
import type { BlogViews } from "../types";

export { useBlogPosts } from "./posts";

/**
 * The theme of `blogPlugin()`: the layout `blog.post` of the posts, and the components of the index, of the tags page
 * and of the page of a tag, each in the home layout.
 */
export default {
  layouts: { "blog.post": () => import("./BlogPost.vue") },
  views: {
    "blog.index": () => import("./BlogIndex.vue"),
    "blog.tags": () => import("./BlogTags.vue"),
    "blog.tag": () => import("./BlogTag.vue"),
  },
} satisfies PluginTheme<{ views: BlogViews }>;
