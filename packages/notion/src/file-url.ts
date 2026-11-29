import { addBasePath } from "vuesho/client";
import { getNotionFileUrl, type NotionAssetBlock } from "./blocks";
import { DEFAULT_FILES_PATH, getFilePath, isInternalAsset } from "./file-path";

export interface NotionFileUrlResolverOptions {
  /** The ID of the Notion page the blocks belong to, a page of the content source of `notionPlugin()`. */
  pageId: string;
  /**
   * `files.path` of `createNotion()`, where `notionPlugin()` serves the files.
   * @defaultValue "/notion-files"
   */
  path?: string;
}

/**
 * Gives `getFileUrl` of `NotionRenderer`, for blocks that a component renders itself. A file hosted by Notion, whose
 * URL expires, leads to the route of `notionPlugin()` that serves it, while another file keeps its URL.
 */
export function createNotionFileUrlResolver({
  pageId,
  path = DEFAULT_FILES_PATH,
}: NotionFileUrlResolverOptions): (block: NotionAssetBlock) => string | undefined {
  return (block) => {
    const url = getNotionFileUrl(block);
    if (!url || !isInternalAsset(block)) return url;

    return addBasePath(getFilePath(path, pageId, block, url));
  };
}
