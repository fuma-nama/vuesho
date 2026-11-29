/**
 * The types of the blocks of Notion and the helpers that read them, which the server and the compiled renderer of
 * `@vuesho/notion/ui` share, and that a copy of the UI made by `vuesho add` imports from the package, since it bundles
 * code of Fumadocs. `@vuesho/notion/ui` gives a site what it reads. It imports no client of Notion, so it runs in the
 * browser.
 *
 * @module
 */
import type { BlockObjectResponse, RichTextItemResponse } from "@notionhq/client";
import {
  blocksToStructuredData as structuredDataOf,
  blocksToTableOfContents as tableOfContentsOf,
  getBlockText as textOf,
  getHeadingDepth as depthOf,
  richTextToPlainText as plainTextOf,
} from "@fumadocs/notion/source";
import type { StructuredData, TOCEntry } from "vuesho/config";

/** The fields of a block about who edited it and when, which the browser doesn't receive. */
export const BLOCK_META = [
  "object",
  "created_time",
  "created_by",
  "last_edited_time",
  "last_edited_by",
  "parent",
  "archived",
  "in_trash",
  "has_children",
] as const;

/**
 * A block of a Notion page with its children, as the API gives it but without who edited it and when. The renderer and
 * the components of blocks receive it, and a block of the API is one too.
 */
export type NotionBlock = BlockObjectResponse extends infer B
  ? B extends BlockObjectResponse
    ? Omit<B, (typeof BLOCK_META)[number]> & { children?: NotionBlock[] }
    : never
  : never;

export type NotionBlockType = NotionBlock["type"];
export type NotionBlockOfType<T extends NotionBlockType> = Extract<NotionBlock, { type: T }>;

/** Blocks that can carry a file hosted by Notion, as their content or as their icon. */
export type NotionAssetBlock = NotionBlockOfType<
  "audio" | "callout" | "embed" | "file" | "image" | "paragraph" | "pdf" | "video"
>;

export type NotionColor = NotionBlockOfType<"paragraph">["paragraph"]["color"];
export type NotionIcon = NonNullable<NotionBlockOfType<"callout">["callout"]["icon"]>;
export type NotionRichText = RichTextItemResponse;

/**
 * The pages of the site that blocks link to, by their Notion ID without dashes. A link to one of them leads to its page
 * of the site, and other links lead to Notion. `url` is a path of the site without the base path.
 */
export type NotionPageLinks = Record<string, { url: string; title: string }>;

/** Notion IDs are UUIDs, the same in any case and with or without dashes, so this gives them one form. */
export function toNotionId(value: string): string {
  return value.replaceAll("-", "").toLowerCase();
}

export function isAssetBlock(block: NotionBlock): block is NotionAssetBlock {
  return (
    block.type === "audio" ||
    block.type === "callout" ||
    block.type === "embed" ||
    block.type === "file" ||
    block.type === "image" ||
    block.type === "paragraph" ||
    block.type === "pdf" ||
    block.type === "video"
  );
}

type FileIcon = Extract<NotionIcon, { type: "file" | "external" }>;

function isFileIcon(icon: NotionIcon | null): icon is FileIcon {
  return icon?.type === "file" || icon?.type === "external";
}

/** Gives the file of a block of media, or of the icon of a callout or a paragraph. */
export function getAsset(block: NotionAssetBlock) {
  switch (block.type) {
    case "audio":
      return block.audio;
    case "file":
      return block.file;
    case "image":
      return block.image;
    case "pdf":
      return block.pdf;
    case "video":
      return block.video;
    case "callout":
      return isFileIcon(block.callout.icon) ? block.callout.icon : undefined;
    case "paragraph":
      return isFileIcon(block.paragraph.icon) ? block.paragraph.icon : undefined;
  }
}

export function getNotionFileUrl(block: NotionAssetBlock): string | undefined {
  if (block.type === "embed") return block.embed.url;
  const asset = getAsset(block);
  if (!asset) return;
  return asset.type === "file" ? asset.file.url : asset.external.url;
}

export function getHeading(block: NotionBlock) {
  switch (block.type) {
    case "heading_1":
      return block.heading_1;
    case "heading_2":
      return block.heading_2;
    case "heading_3":
      return block.heading_3;
    case "heading_4":
      return block.heading_4;
  }
}

export function walkBlocks(blocks: NotionBlock[], visit: (block: NotionBlock) => void): void {
  for (const block of blocks) {
    visit(block);
    if (block.children) walkBlocks(block.children, visit);
  }
}

// The helpers of `@fumadocs/notion`, bundled, are typed for its blocks, which have the fields of who edited them and
// when. They read none of those fields, so they take the blocks that the browser receives too. Their types are given
// here, since those of Fumadocs would bring the augmentations of `fumadocs-core` into the declarations of the package.

export const richTextToPlainText: (value: NotionRichText[]) => string = plainTextOf;
export const getBlockText = textOf as (block: NotionBlock) => string;
export const getHeadingDepth = depthOf as (block: NotionBlock) => number | undefined;
/** Gives the headings of the blocks and the text under each, for the search index. A heading's id is its block's. */
export const blocksToStructuredData = structuredDataOf as (blocks: NotionBlock[]) => StructuredData;
/** Gives the headings of the blocks, linking to the ids of their blocks. */
export const blocksToTableOfContents = tableOfContentsOf as (blocks: NotionBlock[]) => TOCEntry[];
