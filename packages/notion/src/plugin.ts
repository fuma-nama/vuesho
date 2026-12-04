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

/** The body of a page without its highlighted code, which the Markdown of the page reads too. */
type LinkedBody = Omit<NotionBodyProps, "code">;

/** Declares the body that the pages of the Notion plugin have. */
export type NotionPluginTypes = { bodies: { notion: NotionBodyProps } };

/** Visits each item of rich text in a block, outside of its children. */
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

/**
 * Renders the pages of every Notion data source of `createNotion()`: their blocks, with the components of the theme
 * `@vuesho/notion/theme`, and their table of contents, search index, Markdown and dates. It serves the files that Notion
 * hosts at the route of `files` of each data source.
 */
export function notionPlugin<C extends AppShape>(): Plugin<C, NotionPluginTypes> {
  /**
   * The bodies with the URLs of their files, their links to the pages of the site and the dates of their meeting notes,
   * by the pages of their language: `getLoader()` is a new object at each read of the source. A page without a
   * translation has the page ref of its fallback, so the language is a key too.
   */
  const linkedBodies = createCache<Promise<LinkedBody>>();
  /** The highlighted code of each page, with the highlighter of a start of the site, in every language. */
  const highlightedCode = createCache<Promise<NotionBodyProps["code"]>>();

  /**
   * A copy of the blocks of a page for the browser, without who edited them and when, with the URLs of their files on
   * the site, their links to the pages of the site, and the dates of their meeting notes in the language of the page.
   */
  const getLinkedBody = (ctx: Context, page: AppShape["page"], ref: NotionPageRef) => {
    // The language the page renders in.
    const lang = page.locale ?? ctx.defaultLanguage;
    return linkedBodies([ctx, ctx.getLoader(), lang, ref], async () => {
      // The Notion pages of the site in the language, by their Notion ID without dashes.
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

        // The Notion page that a child page or a link to a page leads to.
        let target: string | undefined;
        if (block.type === "child_page") target = toNotionId(block.id);
        else if (block.type === "link_to_page" && block.link_to_page.type === "page_id") {
          target = toNotionId(block.link_to_page.page_id);
        }
        if (target && sitePages.has(target)) pages[target] = sitePages.get(target)!;

        // The start and the end of the event of meeting notes, as ISO dates.
        let notes;
        if (block.type === "meeting_notes") notes = block.meeting_notes;
        else if (block.type === "transcription") notes = block.transcription;
        const event = notes?.calendar_event;
        for (const date of event ? [event.start_time, event.end_time] : []) {
          const time = new Date(date).getTime();
          dates[date] = Number.isNaN(time) ? date : dateFormat.format(time);
        }

        // A link to a page of the site leads to that page, and any other link to Notion leads to Notion.
        walkRichText(block, (item) => {
          // A link leads to a Notion page by a URL of Notion, or by a path of Notion like `/Title-<id>`.
          let path = item.href;
          if (path && (!path.startsWith("/") || path.startsWith("//"))) {
            const url = URL.parse(path);
            path = url && /(^|\.)notion\.(so|site)$/.test(url.hostname) ? url.pathname : undefined;
          }

          const segment = path?.split(/[?#]/)[0]!.split("/").pop() ?? "";
          const match = /(?:^|-)([0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(
            segment,
          );
          let id = match?.[1] && toNotionId(match[1]);
          if (!id && item.type === "mention" && item.mention.type === "page") {
            id = toNotionId(item.mention.page.id);
          }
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
      // The data sources with the same path of their files share its route, where the IDs of the pages tell them apart.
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
