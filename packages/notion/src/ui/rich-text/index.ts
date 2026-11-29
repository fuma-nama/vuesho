import type { NotionIcon as Icon } from "../blocks";

export { default as NotionRichText } from "./NotionRichText.vue";
export { default as NotionIcon } from "./NotionIcon.vue";

export interface NotionRichTextProps {
  value: import("../blocks").NotionRichText[];
}

/**
 * Whether an icon of Notion has a visual representation, which `NotionIcon` renders: callers fall back to their own icon
 * otherwise, instead of rendering an empty space. Notion's built-in "noticon" set has no public glyph source.
 */
export function hasNotionIcon(icon: Icon | null | undefined): icon is Icon {
  return !!icon && icon.type !== "icon";
}
