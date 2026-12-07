import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import type { HighlightedCode } from "vuesho/highlight";
import {
  BLOCK_META,
  blocksToStructuredData,
  blocksToTableOfContents,
  getAsset,
  getNotionFileUrl,
  isAssetBlock,
  richTextToPlainText,
  toNotionId,
  walkBlocks,
  type NotionBlock,
  type NotionPageLinks,
} from "./blocks";
import { getFilePath, isInternalAsset } from "./file-path";
import { createFileRoute } from "./file-route";
import { blocksToMarkdown, toCodeLanguage } from "./markdown";
import { getNotionPage, type NotionPageRef } from "./source";

/** The props of the body of a Notion page, which the component `bodies.notion` of the theme receives. */
export interface NotionBodyProps {
  /**
   * The blocks of the page, with the URLs of their files on the site when the plugin serves them, and the links of
   * their text leading to the pages of the site.
   */
  blocks: NotionBlock[];
  /** The highlighted code blocks, by the ID of their block. */
  code: Record<string, HighlightedCode>;
  /** The pages of the site that the blocks link to, by their Notion ID without dashes. */
  pages: NotionPageLinks;
  /** The dates of the meeting notes as text in the language of the page, by their ISO date. */
  dates?: Record<string, string>;
}

type LinkedBody = Omit<NotionBodyProps, "code">;

/** Declares the body that the pages of the Notion plugin have. */
export type NotionPluginTypes = { bodies: { notion: NotionBodyProps } };

function walkRichText(value: unknown, visit: (item: Record<string, any>) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walkRichText(item, visit);
  } else if (value && typeof value === "object") {
    const record = value as Record<string, any>;
    if (typeof record.plain_text === "string" && record.annotations) {
      visit(record);
      return;
    }

    for (const key in record) {
      if (key !== "children") walkRichText(record[key], visit);
    }
  }
}

function getBlockLinkTarget(block: NotionBlock): string | undefined {
  if (block.type === "child_page") return toNotionId(block.id);
  if (block.type === "link_to_page" && block.link_to_page.type === "page_id") {
    return toNotionId(block.link_to_page.page_id);
  }
}

function getMeetingEventDates(block: NotionBlock): string[] {
  let notes;
  if (block.type === "meeting_notes") notes = block.meeting_notes;
  else if (block.type === "transcription") notes = block.transcription;
  const event = notes?.calendar_event;
  return event ? [event.start_time, event.end_time] : [];
}

function getRichTextLinkTarget(item: Record<string, any>): string | undefined {
  let path = item.href;
  const isRootPath = path?.startsWith("/") && !path.startsWith("//");
  if (path && !isRootPath) {
    const url = URL.parse(path);
    path = url && /(^|\.)notion\.(so|site)$/.test(url.hostname) ? url.pathname : undefined;
  }

  const lastSegment = path?.split(/[?#]/)[0]!.split("/").pop() ?? "";
  const pageIdAtEnd = /(?:^|-)([0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;
  const match = pageIdAtEnd.exec(lastSegment);
  if (match?.[1]) return toNotionId(match[1]);
  if (item.type === "mention" && item.mention.type === "page") {
    return toNotionId(item.mention.page.id);
  }
}

/**
 * Renders the pages of every Notion data source of `createNotion()`: their blocks, with the components of the theme
 * `@vuesho/notion/theme`, and their table of contents, search index, Markdown and dates. It serves the files that Notion
 * hosts at the route of `files` of each data source.
 */
export function notionPlugin<C extends AppShape>(): Plugin<C, NotionPluginTypes> {
  const linkedBodies = createCache<Promise<LinkedBody>>();
  const highlightedCode = createCache<Promise<NotionBodyProps["code"]>>();

  const getLinkedBody = (ctx: Context, page: AppShape["page"], ref: NotionPageRef) => {
    const lang = page.locale ?? ctx.defaultLanguage;
    const loader = ctx.getLoader();
    return linkedBodies([ctx, loader, lang, ref], async () => {
      const sitePages = new Map<string, NotionPageLinks[string]>();
      for (const each of ctx.getPages(lang)) {
        const own = getNotionPage(each.data);
        if (own) sitePages.set(toNotionId(own.page.id), { url: each.url, title: each.data.title! });
      }

      const dateFormat = new Intl.DateTimeFormat(ctx.getSite(lang).lang, {
        dateStyle: "medium",
        timeStyle: "short",
      });
      const blocks = structuredClone(await ref.load());
      const pages: NotionPageLinks = {};
      const dates: Record<string, string> = {};
      const { files } = ref.dataSource;

      walkBlocks(blocks, (block) => {
        for (const key of BLOCK_META) delete (block as Record<string, unknown>)[key];

        if (files && isAssetBlock(block) && isInternalAsset(block)) {
          const url = getFilePath(files, ref.page.id, block, getNotionFileUrl(block)!);
          if (block.type === "embed") block.embed.url = ctx.addBasePath(url);
          else (getAsset(block) as { file: { url: string } }).file.url = ctx.addBasePath(url);
        }

        const target = getBlockLinkTarget(block);
        if (target && sitePages.has(target)) pages[target] = sitePages.get(target)!;

        for (const date of getMeetingEventDates(block)) {
          const time = new Date(date).getTime();
          dates[date] = Number.isNaN(time) ? date : dateFormat.format(time);
        }

        walkRichText(block, (item) => {
          const id = getRichTextLinkTarget(item);
          if (!id) return;

          const page = sitePages.get(id);
          item.href = page ? ctx.addBasePath(page.url) : `https://www.notion.so/${id}`;
        });
      });

      if (Object.keys(dates).length === 0) return { blocks, pages };
      return { blocks, pages, dates };
    });
  };

  return {
    name: "notion",
    theme: "@vuesho/notion/theme",
    stylesheet: "@vuesho/notion/css/notion.css",
    routes({ createApi }) {
      const paths = new Set<string>();
      for (const page of this.getPages()) {
        const files = getNotionPage(page.data)?.dataSource.files;
        if (files) paths.add(files);
      }

      for (const path of paths) createApi(createFileRoute(this, path));
    },
    async getPageBody(page) {
      const ref = getNotionPage(page.data);
      if (!ref) return;

      const [body, code] = await Promise.all([
        getLinkedBody(this, page, ref),
        highlightedCode([this, ref], async () => {
          const code: NotionBodyProps["code"] = {};
          const { highlighter } = ref.dataSource;
          if (highlighter === false) return code;

          const blocks: Extract<NotionBlock, { type: "code" }>[] = [];
          walkBlocks(await ref.load(), (block) => {
            if (block.type === "code") blocks.push(block);
          });
          if (blocks.length === 0) return code;

          const { highlightCode } = await import("vuesho/highlight");
          await Promise.all(
            blocks.map(async (block) => {
              code[block.id] = await highlightCode(richTextToPlainText(block.code.rich_text), {
                lang: toCodeLanguage(block.code.language),
                highlighter: highlighter || undefined,
              });
            }),
          );

          return code;
        }),
      ]);
      return { type: "notion", props: { ...body, code } };
    },
    async getPageToc({ data }) {
      const ref = getNotionPage(data);
      if (ref) return blocksToTableOfContents(await ref.load());
    },
    async getPageStructuredData({ data }) {
      const ref = getNotionPage(data);
      if (ref) return blocksToStructuredData(await ref.load());
    },
    async getPageText(page) {
      const ref = getNotionPage(page.data);
      if (!ref) return;

      const { blocks, pages } = await getLinkedBody(this, page, ref);
      return blocksToMarkdown(blocks, pages, (path) => this.addBasePath(path));
    },
    getPageCreatedAt({ data }) {
      const ref = getNotionPage(data);
      if (ref) return new Date(ref.page.created_time);
    },
    getPageLastModified({ data }) {
      const ref = getNotionPage(data);
      if (ref) return new Date(ref.page.last_edited_time);
    },
  };
}
