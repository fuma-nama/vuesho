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

export type ZBSearchTokenizer = DefaultTokenizerConfig | Tokenizer;

export function createDatabaseSearch(
  db: AnyZBSearch,
  options: ZBSearchOptions = {},
): SearchFunction {
  const { perPage = 8, ...params } = options;
  const hasEmbeddings = "embeddings" in db.schema;

  return async (query, { tag, limit = 60, ...rest }) => {
    const mode = hasEmbeddings ? rest.mode : undefined;

    const result = await search(db, {
      ...params,
      term: query,
      limit,
      ...(mode && { mode }),
      properties: mode ? ["content", "embeddings"] : ["content"],
      ...(tag?.length && { where: { tags: { containsAll: tag } } }),
    } as Parameters<typeof search>[1]);

    const hits = result.hits.map(({ document }) => document as SearchDocument);
    return groupResults(hits, (id) => getByID(db, id) as SearchDocument | undefined, {
      limit,
      perPage,
    });
  };
}

// ZBSearch throws on a `language` beside a tokenizer, so the default language is left out then, as Fumadocs does.
export function createDatabase(language?: string): AnyZBSearch {
  const { tokenizer, components, plugins } = modules ?? {};
  const customTokenizer = tokenizer ?? components?.tokenizer;
  const setsLanguage = language !== undefined || !customTokenizer;

  return create({
    schema: plugins ? { ...schema, embeddings: "vector[512]" } : schema,
    // The sorter keeps a sorted copy of every string for `sortBy`, which no search passes: a third of the index on
    // Vuesho's docs.
    sort: { enabled: false },
    ...(setsLanguage && { language: language ?? "multilingual" }),
    ...(plugins && { plugins }),
    // A copy of a config, since ZBSearch writes its default language into a config without one.
    components: {
      ...components,
      ...(customTokenizer && {
        tokenizer: "tokenize" in customTokenizer ? customTokenizer : { ...customTokenizer },
      }),
    },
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
