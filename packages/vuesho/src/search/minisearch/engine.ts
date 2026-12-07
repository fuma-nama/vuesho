import modules from "#vuesho/minisearch-modules";
import MiniSearch, { type AsPlainObject, type Options, type SearchResult } from "minisearch";
import { groupResults, type SearchDocument, type SearchFunction } from "../engine";

/** The saved index of a language, with the language its words were split in, so a query is split the same way. */
export interface MiniSearchIndex {
  /** The language tag of the pages. */
  lang: string;
  index: AsPlainObject;
}

export type MiniSearchStemmer = (word: string, lang: string) => string;

const STORED: (keyof SearchDocument)[] = [
  "page_id",
  "type",
  "content",
  "url",
  "breadcrumbs",
  "tags",
  "table",
];

const BOOST: Record<SearchDocument["type"], number> = { page: 4, heading: 2, text: 1 };

const PUNCTUATION = /\p{P}+/u;

// `Intl.Segmenter` keeps `vi.useFakeTimers` as one word, where a reader looks for `useFakeTimers`.
function tokenizer(lang: string): (text: string) => string[] {
  const segmenter = new Intl.Segmenter(lang, { granularity: "word" });

  return (text) => {
    const words: string[] = [];

    for (const { segment, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike) continue;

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

export function createIndex(lang: string, documents: SearchDocument[]): MiniSearch<SearchDocument> {
  const index = new MiniSearch(optionsOf(lang));
  index.addAll(documents);
  return index;
}

const toDocument = (id: string, stored: Record<string, unknown>) =>
  ({ ...stored, id }) as SearchDocument;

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
