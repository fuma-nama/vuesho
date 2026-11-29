import type { Client, PageObjectResponse, QueryDataSourceParameters } from "@notionhq/client";
import { createNotion as createFumadocsSource } from "@fumadocs/notion/source";
import { createCache, type Source, type SourceFile } from "vuesho/config";
import type { Highlighter } from "vuesho/highlight";
import type { NotionBlock } from "./blocks";
import { DEFAULT_FILES_PATH } from "./file-path";

// The source of `@fumadocs/notion`, bundled, queries the data source, reads the title, the slug and the description of
// each page from its properties, and fetches the blocks of a page with their children. This adapter gives each page the
// data of Vuesho, and the paths of Vuesho. Its options declare their own types, since those of Fumadocs bring the
// augmentations of `mdast` and `vfile` of `fumadocs-core` into the declarations of the package, and the call to the
// source checks that both agree.

/**
 * The key of the Notion page on `page.data`. A symbol keeps the page as the API gives it out of what the browser
 * receives, since the `data` of a file of a source is sent as JSON.
 */
export const notionKey: unique symbol = Symbol("vuesho:notion");

/** The options of `createNotion()` that the plugin renders the pages of a data source with. */
export interface NotionDataSource {
  client: Client;
  /** The route of the files that Notion hosts, without its trailing slash, or `false` to keep the URLs of Notion. */
  files: string | false;
  highlighter?: Highlighter | false;
}

/** What the plugin reads of a page of a Notion source, on the server. */
export interface NotionPageRef {
  /** The page as the Notion API gives it, with its properties. */
  page: PageObjectResponse;
  /** Fetches the blocks of the page with their children, once per read of the source. */
  load: () => Promise<NotionBlock[]>;
  /** The data source of the page. */
  dataSource: NotionDataSource;
}

/** The data of a page of a Notion source, `page.data`, which the browser receives as JSON. */
export interface NotionPageData {
  title: string;
  description?: string;
  /** The emoji of the page, its icon in the sidebar. */
  icon?: string;
  /** The URL of the cover when it is a file outside of Notion, since a file of Notion expires an hour after it is read. */
  cover?: string;
  [notionKey]: NotionPageRef;
}

export interface NotionPropertyMap {
  /**
   * The name of the title property.
   * @defaultValue the first title property
   */
  title?: string;
  /**
   * The name of the property with the URL path of a page.
   * @defaultValue a property named `Slug`
   */
  slug?: string;
  /**
   * The name of the property with the description of a page.
   * @defaultValue a property named `Description`
   */
  description?: string;
}

/** What the source reads from the properties of a page. */
export interface NotionPageInfo {
  title: string;
  description?: string;
  slugs: string[];
}

export type NotionQuery = Omit<
  QueryDataSourceParameters,
  "data_source_id" | "result_type" | "start_cursor"
>;

export interface NotionSourceOptions<D extends object = {}> {
  /** The folder for the pages in the site's file tree, which sets their URLs. */
  baseDir?: string;
  /** The properties that give a page's title, URL and description. */
  properties?: NotionPropertyMap;
  /** Filters, sorts or otherwise changes the data source query, for example to list only published pages. */
  query?: NotionQuery;
  /**
   * Gives more page data from its properties, like its tags, merged over its title, description, icon and cover, for a
   * layout to read from `page.data`. It's sent to the browser, so every value must be serializable.
   */
  data?: (page: PageObjectResponse) => D;
  /** Gives a page's file path, which sets its URL. @defaultValue its slugs, with `.md` */
  generatePath?: (page: PageObjectResponse, info: NotionPageInfo) => string | Promise<string>;
  /**
   * How long the server keeps the pages it read, in milliseconds. The first request after that reads the data source
   * again. With 0, every request reads it.
   *
   * @defaultValue until `revalidateLoader()`
   */
  staleTime?: number;
}

export interface CreateNotionOptions {
  /**
   * A `@notionhq/client` client, with the token of an integration the data source is shared with, like `new Client({
   * auth: process.env.NOTION_TOKEN })`.
   */
  client: Client;
  /** The ID of the Notion data source that holds the pages to publish, not its database's ID. */
  dataSourceId: string;
  /** How many block requests run at once. @defaultValue 4 */
  blockConcurrency?: number;
  /**
   * Serves Notion-hosted files from the site, since their URLs expire an hour after they're read. A page rendered on
   * request links to a route that redirects to a fresh URL, and a build generates the files. `false` keeps Notion's
   * URLs, for content whose files are hosted elsewhere. Data sources with the same path share its route.
   *
   * @defaultValue `{ path: "/notion-files" }`
   */
  files?: false | { path?: string };
  /**
   * Highlights code blocks on the server with a highlighter from `vuesho/highlight`, like `createHighlights({ themes
   * })`, instead of the site's. `false` renders plain code.
   *
   * @defaultValue the site's highlighter, which `highlight` of `markdown` of the config gives
   */
  highlighter?: Highlighter | false;
}

/** A data source of Notion, made by `createNotion()`. */
export interface NotionIntegration {
  /** Creates a dynamic content source of the pages of the data source. */
  source: <D extends object = {}>(
    options?: NotionSourceOptions<D>,
  ) => Source<{ pageData: NotionPageData & D; metaData: {} }>;
  /** Fetches the blocks of a page with their children. */
  getBlocks: (pageId: string) => Promise<NotionBlock[]>;
}

/** Reads the pages of a Notion data source as a content source, for `notionPlugin()` to render. */
export function createNotion({
  client,
  dataSourceId,
  blockConcurrency = 4,
  files = {},
  highlighter,
}: CreateNotionOptions): NotionIntegration {
  const notion = createFumadocsSource({ client, dataSourceId, blockConcurrency });
  const getBlocks = (pageId: string): Promise<NotionBlock[]> => notion.getBlocks(pageId);
  const dataSource: NotionDataSource = {
    client,
    files: files && (files.path ?? DEFAULT_FILES_PATH).replace(/\/+$/, ""),
    highlighter,
  };

  return {
    getBlocks,
    source<D extends object = {}>(options: NotionSourceOptions<D> = {}) {
      type NotionFile = SourceFile<{ pageData: NotionPageData & D; metaData: {} }>;
      return {
        baseDir: options.baseDir,
        staleTime: options.staleTime,
        async files() {
          // The bundled source fails on a path outside the source, and on two pages of one path.
          const source = notion.dynamicSource({
            properties: options.properties,
            query: options.query,
            generatePath:
              options.generatePath ??
              ((_page, info) =>
                info.slugs.length === 0 ? "index.md" : `${info.slugs.join("/")}.md`),
          });
          const files = await source.files();

          // The path gives the URL, so the slugs of the files are left out.
          const out: NotionFile[] = [];
          for (const file of files) {
            if (file.type !== "page") continue;

            const { notion: page, title, description, icon } = file.data;
            // A failed request, like one that hit a rate limit, is made again the next time.
            const blocks = createCache<Promise<NotionBlock[]>>();
            const ref: NotionPageRef = {
              page,
              dataSource,
              load: () => blocks([], () => getBlocks(page.id)),
            };

            const data = {
              title,
              description,
              icon,
              cover: page.cover?.type === "external" ? page.cover.external.url : undefined,
              ...options.data?.(page),
              [notionKey]: ref,
            } as NotionPageData & D;
            out.push({ type: "page", path: file.path, data });
          }

          return out;
        },
      };
    },
  };
}

/** The Notion page of a page of any Notion data source. */
export const getNotionPage = (data: object): NotionPageRef | undefined =>
  (data as { [notionKey]?: NotionPageRef })[notionKey];
