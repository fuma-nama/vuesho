import { getAsset, toNotionId, type NotionAssetBlock } from "./blocks";

export const DEFAULT_FILES_PATH = "/notion-files";

export function isInternalAsset(block: NotionAssetBlock): boolean {
  if (block.type !== "embed") return getAsset(block)?.type === "file";

  const url = URL.parse(block.embed.url);
  if (url === null) return false;

  const isPresignedS3Url =
    url.searchParams.has("X-Amz-Signature") || url.searchParams.has("X-Amz-Algorithm");
  return isPresignedS3Url || url.hostname.endsWith(".notion-static.com");
}

// A static host serves a file with the type of its extension, so the URL of a file on the site ends with its name.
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

export function getFilePath(
  path: string,
  pageId: string,
  block: NotionAssetBlock,
  url: string,
): string {
  const folder = path.replace(/\/+$/, "");
  return `${folder}/${toNotionId(pageId)}/${toNotionId(block.id)}/${getFileName(block, url)}`;
}
