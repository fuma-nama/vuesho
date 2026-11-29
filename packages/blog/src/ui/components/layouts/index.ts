import type { VNodeChild } from "vue";

export { default as BlogPostView } from "./BlogPostView.vue";
export { default as BlogIndexView } from "./BlogIndexView.vue";
export { default as BlogTagsView } from "./BlogTagsView.vue";
export { default as BlogTagView } from "./BlogTagView.vue";

/** The text of the index, the tags page and the page of a tag, which default to the translated texts of the UI. */
export interface BlogViewOptions {
  heading?: () => VNodeChild;
  description?: () => VNodeChild;
}
