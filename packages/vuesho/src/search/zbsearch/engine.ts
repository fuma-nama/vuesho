/**
 * The ZBSearch engine, in the browser and on the server: a database of ZBSearch with the records of a language, in a
 * part of the schema of `fumadocs-core/search/server`, saved and loaded again in the browser.
 *
 * @module
 */
import modules from "#vuesho/zbsearch-database";
import {
  create,
  getByID,
  load,
  search,
  type AnyZBSearch,
  type DefaultTokenizerConfig,
  type RawData,
  type Tokenizer,
} from "zbsearch";
import { groupResults, type SearchDocument, type SearchFunction } from "../engine";

/**
 * The schema of a database: the properties of Fumadocs' schema that a search matches or filters by, which ZBSearch
 * indexes. It leaves out `locale`, as a database of Vuesho has the records of one language, and the others, like
 * `page_id`, which a record keeps, since ZBSearch stores the whole document. `embeddings`, the vectors of a vector
 * search, is added only with plugins, since only a plugin of ZBSearch fills it.
 */
export const schema = { content: "string", tags: "enum[]" } as const;

/** The options of a search that the browser receives with the database, so they are values: see ZBSearch's search. */
export interface ZBSearchOptions {
  /** The edits a term of the query may differ by from a word. @defaultValue 0 */
  tolerance?: number;
  /** Whether a record must have every term of the query, 0, or any of them, 1. @defaultValue 1 */
  threshold?: number;
  /** Whether a term matches only a whole word. @defaultValue false */
  exact?: boolean;
  /** The most records of a page among the results. @defaultValue 8 */
  perPage?: number;
}

/** The saved database of a language, as Fumadocs exports it, with the options of the search. */
export type ZBSearchIndex = RawData & { type: "advanced"; search?: ZBSearchOptions };

/** The tokenizer of a database: ZBSearch's tokenizer config, or a tokenizer of its own. */
export type ZBSearchTokenizer = DefaultTokenizerConfig | Tokenizer;

/** Searches a database, grouping the records by page, as `searchAdvanced` of Fumadocs. */
export function createDatabaseSearch(
  db: AnyZBSearch,
  options: ZBSearchOptions = {},
): SearchFunction {
  const { perPage = 8, ...params } = options;
  // A database without `embeddings`, which only a plugin fills, searches by words, as an engine without vectors does.
  const vectors = "embeddings" in db.schema;

  return async (query, { tag, limit = 60, ...rest }) => {
    const mode = vectors ? rest.mode : undefined;

    const result = await search(db, {
      ...params,
      term: query,
      limit,
      ...(mode && { mode }),
      properties: mode ? ["content", "embeddings"] : ["content"],
      ...(tag?.length && { where: { tags: { containsAll: tag } } }),
    } as Parameters<typeof search>[1]);

    // The records best first, which `groupResults()` groups by page.
    const hits = result.hits.map(({ document }) => document as SearchDocument);
    return groupResults(hits, (id) => getByID(db, id) as SearchDocument | undefined, {
      limit,
      perPage,
    });
  };
}

/**
 * A database with the schema, which the plugin fills and the browser loads the saved one into, with the tokenizer, the
 * components and the plugins of the modules of `zbsearchPlugin()`. ZBSearch throws on a `language` beside a tokenizer,
 * which has its own, so the default language, every one by `Intl.Segmenter`, is left out then, as Fumadocs does, while
 * a `language` the site gives is passed, so ZBSearch names the clash.
 */
export function createDatabase(language?: string): AnyZBSearch {
  const { tokenizer, components, plugins } = modules ?? {};
  const own = tokenizer ?? components?.tokenizer;

  return create({
    // A plugin fills the vectors of a vector search, in the size of Fumadocs' schema.
    schema: plugins ? { ...schema, embeddings: "vector[512]" } : schema,
    // The sorter keeps a sorted copy of every string of the schema for `sortBy`, which no search of Vuesho passes:
    // results are ranked by their score, and filtered and grouped through the index and the stored documents. Turned
    // off, it leaves a third of the index out (measured on Vuesho's docs).
    sort: { enabled: false },
    ...((language !== undefined || !own) && { language: language ?? "multilingual" }),
    ...(plugins && { plugins }),
    // A copy of a config, since ZBSearch writes its default language into a config without one.
    components: { ...components, ...(own && { tokenizer: "tokenize" in own ? own : { ...own } }) },
  } as Parameters<typeof create>[0]);
}

/**
 * The browser part of the ZBSearch engine, which its theme names: the database of the index, made as the plugin made
 * it, with the modules of its options.
 */
export default function zbsearch(index: ZBSearchIndex): SearchFunction {
  // The saved database goes into a new one made with the options of the plugin: ZBSearch restores only the language of
  // the tokenizer.
  const db = createDatabase();
  load(db, index);

  return createDatabaseSearch(db, index.search);
}
