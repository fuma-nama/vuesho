import { APIErrorCode, isFullBlock, isNotionClientError } from "@notionhq/client";
import type { ApiRoute, AppShape, Context } from "vuesho/config";
import {
  getAsset,
  getNotionFileUrl,
  isAssetBlock,
  toNotionId,
  walkBlocks,
  type NotionAssetBlock,
  type NotionBlock,
} from "./blocks";
import { getFileName, isInternalAsset } from "./file-path";
import { getNotionPage, type NotionPageRef } from "./source";
import { VueshoError } from "vuesho/config";

// A remembered URL of a file is used until this long before Notion expires it.
const EXPIRY_MARGIN = 60_000;

const respondNotFound = () => new Response("Notion file not found", { status: 404 });

/** When Notion expires the URL of the file of a block. */
function getExpiry(block: NotionAssetBlock): number | undefined {
  const asset = block.type === "embed" ? undefined : getAsset(block);
  if (asset?.type === "file") return Date.parse(asset.file.expiry_time);
}

/** The blocks of a page whose files Notion hosts. */
async function collectAssetBlocks(ref: NotionPageRef): Promise<NotionAssetBlock[]> {
  const out: NotionAssetBlock[] = [];
  walkBlocks(await ref.load(), (block) => {
    if (isAssetBlock(block) && isInternalAsset(block)) out.push(block);
  });

  return out;
}

/** The Notion pages whose files the route at `path` serves, with the key of the source of each. */
function findServedPages(ctx: Context, path: string) {
  const out: { source: AppShape["source"]; ref: NotionPageRef }[] = [];
  for (const page of ctx.getPages()) {
    const ref = getNotionPage(page.data);
    if (ref?.dataSource.files === path) out.push({ source: page.type, ref });
  }

  return out;
}

/**
 * Creates the route at `path` that serves the files Notion hosts for the pages of the data sources whose files are at
 * `path`. The files render as the pages do: a build writes the files, while a server redirects to a new URL of Notion.
 */
export function createFileRoute(
  ctx: Context,
  path: string,
): ApiRoute<`${string}/[page]/[block]/[name]`> {
  /** The URL of a Notion file by its page and block, until Notion expires it. */
  const remembered = new Map<string, { url: string; expires: number }>();

  const sources = new Set(findServedPages(ctx, path).map((page) => page.source));
  const render = ctx.getContentRender([...sources]);

  const listStaticParams = async () => {
    const out: { page: string; block: string; name: string }[] = [];
    for (const { ref } of findServedPages(ctx, path)) {
      for (const block of await collectAssetBlocks(ref)) {
        const name = getFileName(block, getNotionFileUrl(block)!);
        out.push({ page: toNotionId(ref.page.id), block: toNotionId(block.id), name });
      }
    }

    return out;
  };

  return {
    path: `${path}/[page]/[block]/[name]`,
    render,
    staticParams: render === "static" ? listStaticParams : undefined,
    GET: async (_request, { params }) => {
      const pageId = params.page;
      const page = findServedPages(ctx, path).find(({ ref }) => toNotionId(ref.page.id) === pageId);
      if (!page) return respondNotFound();

      const assets = await collectAssetBlocks(page.ref);
      const block = assets.find((each) => toNotionId(each.id) === params.block);
      if (!block) return respondNotFound();

      // A build writes the file of the block into its output.
      if (render === "static") {
        const response = await fetch(getNotionFileUrl(block)!);
        if (!response.ok) {
          throw new VueshoError(
            `Notion answers ${response.status} for the file of the block "${block.id}" of the page "${pageId}".`,
          );
        }

        const type = response.headers.get("Content-Type");
        return new Response(response.body, type ? { headers: { "Content-Type": type } } : {});
      }

      // A server redirects to a valid URL of the file of the block.
      const key = `${pageId}:${toNotionId(block.id)}`;
      let file = remembered.get(key);
      if (!file || file.expires <= Date.now()) {
        // The block as Notion gives it now, when the URL of its file that the source read is about to expire.
        let current: NotionAssetBlock | undefined = block;
        const expiry = getExpiry(block);
        if (expiry !== undefined && expiry - EXPIRY_MARGIN <= Date.now()) {
          current = undefined;
          try {
            const { client } = page.ref.dataSource;
            const response = await client.blocks.retrieve({ block_id: block.id });
            if (isFullBlock(response) && isAssetBlock(response as NotionBlock)) {
              current = response as NotionAssetBlock;
            }
          } catch (error) {
            if (!isNotionClientError(error) || error.code !== APIErrorCode.ObjectNotFound)
              throw error;
          }
        }

        const url = current && getNotionFileUrl(current);
        if (!url || !/^https?:\/\//.test(url)) return respondNotFound();

        const expires = getExpiry(current!);
        file = { url, expires: expires === undefined ? 0 : expires - EXPIRY_MARGIN };
        if (expires !== undefined) remembered.set(key, file);
      }

      return new Response(null, {
        status: 302,
        headers: { "Cache-Control": "private, no-store", Location: file.url },
      });
    },
  };
}
