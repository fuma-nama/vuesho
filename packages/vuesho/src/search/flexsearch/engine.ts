/**
 * The FlexSearch engine, in the browser and on the server: a document index of FlexSearch with the records of a
 * language, as `fumadocs-core/search/flexsearch` builds it, exported and imported again in the browser.
 *
 * @module
 */
import FlexSearch, { type Document, type Encoders } from "flexsearch";
import {
  groupResults,
  type SearchDocument,
  type SearchFunction,
  type StaticSearch,
} from "../engine";

/**
 * The options of the index, which the browser receives with it, so they are values: see the options of a document
 * index of FlexSearch.
 */
export interface FlexsearchOptions {
  /** How a word is indexed: `full` matches any part of it. @defaultValue "full" */
  tokenize?: "strict" | "exact" | "default" | "forward" | "reverse" | "bidirectional" | "full";
  /** A charset preset of FlexSearch, `CJK` for Chinese, Japanese and Korean. @defaultValue "Default" */
  encoder?: Extract<Encoders, string>;
  /** The levels of relevance a word has. @defaultValue 9 */
  resolution?: number;
}

/** The exported index of a language: the files of FlexSearch's export, by key. */
export interface FlexsearchIndex {
  raw: Record<string, string>;
  options?: FlexsearchOptions;
}

/**
 * A document index with the options of an index; records are stored, and filtered by the tags of their page. On the
 * server, the options can also be FlexSearch's own, like an `Encoder`.
 */
export function createDocument(options: object = {}): Document<SearchDocument> {
  return new FlexSearch.Document<SearchDocument>({
    tokenize: "full",
    ...options,
    document: { id: "id", index: ["content"], tag: ["tags"], store: true },
  });
}

/** The search over a document index, whose records are keyed by their position. */
export function createDocumentSearch(document: Document<SearchDocument>): SearchFunction {
  const pages = new Map<string, SearchDocument>();

  for (let key = 0, doc = document.get(key); doc; doc = document.get(++key)) {
    if (doc.type === "page") pages.set(doc.id, doc);
  }

  return async (query, { tag, limit = 60 }) => {
    // FlexSearch keeps a record with any of the tags, and a search keeps those with every one, so with several tags the
    // limit applies after they are filtered.
    const several = tag !== undefined && tag.length > 1;
    const found = await document.searchAsync(query, {
      index: "content",
      limit: several ? Infinity : limit,
      ...(tag?.length && { tag: tag.map((each) => ({ tags: each })) }),
    });

    const hits: SearchDocument[] = [];
    for (const key of found[0]?.result ?? []) {
      const doc = document.get(key);
      if (doc && (tag?.every((each) => doc.tags.includes(each)) ?? true)) hits.push(doc);
    }

    return groupResults(hits, (id) => pages.get(id), { limit });
  };
}

/** The browser part of the FlexSearch engine, which its theme names. */
const flexsearch: StaticSearch<FlexsearchIndex> = ({ raw, options }) => {
  const document = createDocument(options);
  for (const [key, data] of Object.entries(raw)) document.import(key, data);

  return createDocumentSearch(document);
};
export default flexsearch;
