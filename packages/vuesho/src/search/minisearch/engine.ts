/**
 * The MiniSearch engine, in the browser and on the server: an index of MiniSearch with the records of a language,
 * saved with the fields its results show, and loaded again in the browser.
 *
 * @module
 */
import modules from "#vuesho/minisearch-modules";
import MiniSearch, { type AsPlainObject, type Options, type SearchResult } from "minisearch";
import { groupResults, type SearchDocument, type SearchFunction } from "../engine";

/** The saved index of a language, with the language its words were split in, so a query is split the same way. */
export interface MiniSearchIndex {
  /** The language tag of the pages. */
  lang: string;
  index: AsPlainObject;
}

/**
 * Gives the stem of a word, in lowercase, of the text of a page or of a query, like "deploy" for "deploying", so the
 * forms of a word find each other. It receives the language tag of the index, like `de`, so a site in several
 * languages stems each with its own stemmer.
 */
export type MiniSearchStemmer = (word: string, lang: string) => string;

/** The fields of a record that a result shows or that a search filters by, which the index stores. */
const STORED: (keyof SearchDocument)[] = [
  "page_id",
  "type",
  "content",
  "url",
  "breadcrumbs",
  "tags",
  "table",
];

/** A match in the title of a page counts more than one in a heading, and one in a heading more than one in a text. */
const BOOST: Record<SearchDocument["type"], number> = { page: 4, heading: 2, text: 1 };

const PUNCTUATION = /\p{P}+/u;

/**
 * The words of a text: those that `Intl.Segmenter` finds in every language, Chinese and Japanese included, split again
 * at their punctuation. The segmenter keeps letters around `.`, `'` and `_` as one word, like `vi.useFakeTimers` or
 * `config.test.ts`, where a reader looks for `useFakeTimers` or `config`.
 */
function tokenizer(lang: string): (text: string) => string[] {
  const segmenter = new Intl.Segmenter(lang, { granularity: "word" });

  return (text) => {
    const words: string[] = [];

    for (const { segment, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike) continue;

      // Most words have no punctuation, so they skip the split.
      if (!PUNCTUATION.test(segment)) {
        words.push(segment);
        continue;
      }

      for (const word of segment.split(PUNCTUATION)) {
        if (word) words.push(word);
      }
    }

    return words;
  };
}

/**
 * The options of an index in a language, the same in the build and in the browser. A search matches the words that
 * start with each word of the query, and those that differ from it by a fifth of its letters, as the local search of
 * VitePress does.
 */
function optionsOf(lang: string): Options<SearchDocument> {
  const stemmer = modules?.stemmer;

  return {
    fields: ["content"],
    storeFields: STORED,
    tokenize: tokenizer(lang),
    processTerm: stemmer
      ? (term) => stemmer(term.toLowerCase(), lang)
      : (term) => term.toLowerCase(),
    searchOptions: {
      prefix: true,
      fuzzy: 0.2,
      boostDocument: (_id, _term, stored) => BOOST[stored!.type as SearchDocument["type"]],
    },
  };
}

/** Indexes the records of a language. */
export function createIndex(lang: string, documents: SearchDocument[]): MiniSearch<SearchDocument> {
  const index = new MiniSearch(optionsOf(lang));
  index.addAll(documents);
  return index;
}

/** The record of a result: its stored fields, with its id. */
const toDocument = (id: string, stored: Record<string, unknown>) =>
  ({ ...stored, id }) as SearchDocument;

/** Searches an index, grouping the records by page. */
export function createIndexSearch(index: MiniSearch<SearchDocument>): SearchFunction {
  return (query, { tag, limit = 60 }) => {
    const filter = tag?.length
      ? (hit: SearchResult) => tag.every((each) => (hit.tags as string[]).includes(each))
      : undefined;
    const hits = index.search(query, filter && { filter });

    return groupResults(
      hits.map((hit) => toDocument(hit.id, hit)),
      (id) => {
        const page = index.getStoredFields(id);
        return page && toDocument(id, page);
      },
      { limit },
    );
  };
}

/** The browser part of the MiniSearch engine, which its theme names: the saved index, loaded with the same options. */
export default function minisearch({ lang, index }: MiniSearchIndex): SearchFunction {
  return createIndexSearch(MiniSearch.loadJS(index, optionsOf(lang)));
}
