import { Charset, Document, Encoder, type DocumentData } from "flexsearch";
import type { StaticSearch } from "vuesho/search";
import type { SortedResult } from "vuesho/search";

export interface PageDocument extends DocumentData {
  url: string;
  title: string;
  /** `null` for a page without one, since FlexSearch takes no `undefined` field. */
  description: string | null;
  content: string;
}

/** A result of a search, in the shape `@fumadocs/ai-chat` lists the results of a search tool. */
export interface PageResult {
  id: string;
  doc: { url: string; title: string; description?: string };
}

/** The index of a language, as the browser loads it on a static site: the files of FlexSearch's export, by key. */
export interface ExportedIndex {
  lang: string;
  raw: Record<string, string>;
}

/** The runs of the scripts written without spaces between words, like Chinese, Japanese and Thai. */
const UNSPACED_SCRIPTS =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu;

/**
 * The document index of a language, the same where it is made and where it is loaded, as the chat route of Fumadocs'
 * docs makes it (`apps/docs/lib/openrouter/route.ts`): the title, description and Markdown of each page, by its URL. It
 * stores only what a result shows. FlexSearch splits words on spaces and punctuation, so a run of Chinese, Japanese or
 * Thai is split into its words by `Intl.Segmenter` first.
 */
function createDocument(lang: string) {
  const segmenter = new Intl.Segmenter(lang, { granularity: "word" });
  return new Document<PageDocument>({
    encoder: new Encoder({
      ...Charset.Default,
      prepare: (text: string) =>
        text.replace(UNSPACED_SCRIPTS, (run) =>
          Array.from(segmenter.segment(run), (part) => part.segment).join(" "),
        ),
    }),
    document: {
      id: "url",
      index: ["title", "description", "content"],
      store: ["title", "description"],
    },
  });
}

export type PageIndex = ReturnType<typeof createDocument>;

export function createIndex(lang: string, documents: PageDocument[]): PageIndex {
  const index = createDocument(lang);
  for (const doc of documents) index.add(doc);

  return index;
}

/** The index of a language as JSON, which `createStaticSearch()` loads again. */
export function saveIndex(lang: string, index: PageIndex): ExportedIndex {
  const raw: Record<string, string> = {};
  index.export((key, data) => {
    raw[key] = data;
  });

  return { lang, raw };
}

/** The pages that match, a match in a title first, then in a description, then in a text. */
export async function searchIndex(
  index: PageIndex,
  query: string,
  limit = 10,
): Promise<PageResult[]> {
  const results = await index.searchAsync(query, { limit, merge: true, enrich: true });
  // FlexSearch applies `limit` to each field before it merges their results.
  return results.slice(0, limit).map(({ id, doc }) => ({
    id: String(id),
    doc: {
      url: String(id),
      title: doc?.title ?? String(id),
      description: doc?.description ?? undefined,
    },
  }));
}

/**
 * The pages a search found as the search dialog lists results, which WebMCP's `search_docs` returns as Fumadocs' does:
 * a page by its title, and its description as a text of the page, with the id of its record in the core's search.
 */
export function toSortedResults(results: readonly PageResult[]): SortedResult[] {
  const sorted: SortedResult[] = [];
  for (const { id, doc } of results) {
    sorted.push({ id, url: doc.url, type: "page", content: doc.title });
    if (doc.description) {
      sorted.push({ id: `${id}#0`, url: doc.url, type: "text", content: doc.description });
    }
  }

  return sorted;
}

/** The search of the index of a static site in the browser, which `createIndexSearch()` of WebMCP's theme imports. */
const createStaticSearch: StaticSearch<ExportedIndex> = ({ lang, raw }) => {
  const index = createDocument(lang);
  for (const [key, data] of Object.entries(raw)) index.import(key, data);

  return async (query, { limit }) => toSortedResults(await searchIndex(index, query, limit));
};
export default createStaticSearch;
