import { getAsset, toNotionId, type NotionAssetBlock } from "./blocks";

/** The path under which `notionPlugin()` serves the files of Notion, unless `files.path` of `createNotion()` sets one. */
export const DEFAULT_FILES_PATH = "/notion-files";

/** Whether the file of a block is hosted by Notion, whose URLs expire an hour after they are read. */
export function isInternalAsset(block: NotionAssetBlock): boolean {
  if (block.type !== "embed") return getAsset(block)?.type === "file";

  const url = URL.parse(block.embed.url);
  return (
    url !== null &&
    (url.searchParams.has("X-Amz-Signature") ||
      url.searchParams.has("X-Amz-Algorithm") ||
      url.hostname.endsWith(".notion-static.com"))
  );
}

/**
 * A static host serves a file with the type of its extension, so the URL of a file on the site ends with its name: the
 * name of a file block, or the last segment of the path of its URL.
 */
export function getFileName(block: NotionAssetBlock, url: string): string {
  let name = block.type === "file" ? block.file.name : "";
  if (!name) {
    try {
      name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    } catch {
      name = "";
    }
  }

  return name.replaceAll(/[^\w.-]+/g, "-").replaceAll(/^[-.]+|-+$/g, "") || "file";
}

/** The path of the site that serves the file of a block of a page, under the path of the files. */
export function getFilePath(
  path: string,
  pageId: string,
  block: NotionAssetBlock,
  url: string,
): string {
  const folder = path.replace(/\/+$/, "");
  return `${folder}/${toNotionId(pageId)}/${toNotionId(block.id)}/${getFileName(block, url)}`;
}
