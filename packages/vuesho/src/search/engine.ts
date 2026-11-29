import type { Awaitable, StructuredData } from "../site/types";
import type { SortedResult } from "./result";

/**
 * A page in the search index of a language, as `buildIndex` of a search plugin gives it: its title, description and
 * the headings and text of its content, with the folders of the page tree above it and the tags results filter by. An
 * engine of its own may read more fields.
 */
export interface SearchIndex {
  /** Unique in the index. Defaults to the page's URL. */
  id: string;
  /** The page's URL: a site path or, for another site's index, its full URL. */
  url: string;
  /** The title the results show. */
  title: string;
  /** The page's summary, left out when its text repeats it. */
  description?: string;
  /** The page tree folders above the page, which the results show. */
  breadcrumbs?: string[];
  /** The tags the dialog filters results by. */
  tag?: string | string[];
  /** The page's headings and the text under each, from `getPageStructuredData()`. */
  structuredData: StructuredData;
}

/** What a search asks for besides its query. */
export interface SearchQueryOptions {
  /** Only pages with every one of these tags. */
  tag?: string[];
  /** The maximum number of results. */
  limit?: number;
  /** A search by meaning, which engines with vectors run, like ZBSearch with a plugin that fills `embeddings`. */
  mode?: "vector";
}

/** Searches an index: on the server for a search that renders on demand, in the browser for a static one. */
export type SearchFunction = (
  query: string,
  options: SearchQueryOptions,
) => Awaitable<SortedResult[]>;

/**
 * The server part of a search engine, for one language: it searches on the server when the search renders on demand,
 * and exports its index for the browser, as JSON, when the search is static.
 */
export interface SearchServer {
  search: SearchFunction;
  /** The index the browser searches: the value of the data route of the language. */
  export: () => Awaitable<unknown>;
}

/**
 * The browser part of a search engine: the default export of the module that `useIndexSearch()` in its theme imports,
 * which receives the index its server exported and returns the search over it.
 */
export type StaticSearch<Index = any> = (index: Index) => Awaitable<SearchFunction>;

/**
 * A record of an index: a page, a heading or a text of the page, which an engine indexes, as `SharedDocument` of
 * Fumadocs names its fields, so a database of Fumadocs loads too.
 */
export type SearchDocument = {
  id: string;
  /** The id of its page. */
  page_id: string;
  type: "page" | "heading" | "text";
  content: string;
  url: string;
  /** Set on the record of a page only. */
  breadcrumbs?: string[];
  /** The tags of its page. */
  tags: string[];
  table?: string;
};

/**
 * The records of the pages of an index, as Fumadocs makes them: a page, its description unless a text repeats it, then
 * its headings and texts, each linking to its heading.
 */
export function toDocuments(indexes: readonly SearchIndex[]): SearchDocument[] {
  const docs: SearchDocument[] = [];

  for (const page of indexes) {
    const tags = page.tag === undefined ? [] : [page.tag].flat();
    const { headings, contents } = page.structuredData;
    let id = 0;
    // The id of a page is its URL, which has no `#`, so a record's id is never another page's, as `recordId()` of
    // Fumadocs gives it (`packages/core/src/search/server/build-doc.ts`).
    const createId = () => `${page.id}#${id++}`;

    docs.push({
      id: page.id,
      page_id: page.id,
      type: "page",
      content: page.title,
      url: page.url,
      ...(page.breadcrumbs?.length && { breadcrumbs: page.breadcrumbs }),
      tags,
    });

    if (page.description && !contents.some((item) => item.content === page.description)) {
      docs.push({
        id: createId(),
        page_id: page.id,
        type: "text",
        content: page.description,
        url: page.url,
        tags,
      });
    }

    for (const heading of headings) {
      docs.push({
        id: createId(),
        page_id: page.id,
        type: "heading",
        content: heading.content,
        url: `${page.url}#${heading.id}`,
        tags,
      });
    }

    for (const item of contents) {
      docs.push({
        id: createId(),
        page_id: page.id,
        type: "text",
        content: item.content,
        url: item.heading ? `${page.url}#${item.heading}` : page.url,
        ...(item.table && { table: item.table }),
        tags,
      });
    }
  }

  return docs;
}

/**
 * The results of a search from the records it found, best first: each page once, where its best record ranks, then the
 * headings and texts of the page that matched, at most `perPage` of them.
 */
export function groupResults(
  hits: Iterable<Pick<SearchDocument, "page_id"> & SortedResult>,
  pageOf: (id: string) => SortedResult | undefined,
  { limit = 60, perPage = 8 }: { limit?: number; perPage?: number } = {},
): SortedResult[] {
  const grouped = new Map<string, SortedResult[]>();

  for (const hit of hits) {
    let list = grouped.get(hit.page_id);
    if (!list) {
      list = [];
      grouped.set(hit.page_id, list);
    }

    if (hit.type !== "page" && list.length < perPage) list.push(hit);
  }

  const out: SortedResult[] = [];

  for (const [id, items] of grouped) {
    const page = pageOf(id);
    if (!page) continue;

    for (const item of [page, ...items]) {
      if (out.length >= limit) return out;

      const { url, type, content, breadcrumbs, table } = item;
      out.push({
        id: item.id.toString(),
        url,
        type,
        content,
        ...(breadcrumbs?.length && { breadcrumbs }),
        ...(table && { table }),
      });
    }
  }

  return out;
}
