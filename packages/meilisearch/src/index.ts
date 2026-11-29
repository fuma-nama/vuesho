/**
 * Search with Meilisearch: the plugin, which gives the dialog its index and fills the index from a build.
 *
 * @module
 */
import { sync, type DocumentRecord } from "fumadocs-core/search/meilisearch";
import type { AppShape, Plugin } from "vuesho/config";
import {
  type SearchOptions,
  createSearchRootProps,
  toServiceDocument,
  syncIndexes,
} from "vuesho/search";
import type { MeilisearchValues } from "./theme";

export interface MeilisearchPluginOptions<C extends AppShape = AppShape> extends Omit<
  SearchOptions<C>,
  "render"
> {
  /** The Meilisearch instance's URL. */
  host: string;
  /** A search key, which the dialog uses. */
  apiKey: string;
  // One index for every language, as in Fumadocs, whose documents carry the locale of their page, which a search filters
  // by (`packages/core/src/search/meilisearch.ts` and `search/client/meilisearch.ts` of Fumadocs).
  /**
   * The index of the pages. On a site with languages, it holds every language's pages, and the dialog searches those in
   * the page's language.
   */
  indexName: string;
  /**
   * An admin key, like `process.env.MEILISEARCH_ADMIN_KEY`. Each build replaces the index's documents with the site's
   * pages. Without it, the site searches an index you fill yourself.
   */
  writeApiKey?: string;
}

/**
 * Search with Meilisearch, an open-source search engine that you host or run on Meilisearch Cloud: the dialog searches
 * the index with the search key, and a build with `writeApiKey` fills it with the pages, as `sync()` of Fumadocs does.
 */
export function meilisearchPlugin<C extends AppShape = AppShape>(
  input: MeilisearchPluginOptions<NoInfer<C>>,
): Plugin<C> {
  const { host, apiKey, indexName } = input;
  // On a site with languages, a document has the language of its page, which the dialog filters by.
  const getLocale = (languages: readonly string[], lang: string) =>
    languages.length > 1 ? lang : undefined;

  return {
    name: "meilisearch",
    theme: "@vuesho/meilisearch/theme",
    rootProps: createSearchRootProps(input, function (lang): MeilisearchValues {
      return {
        host,
        apiKey,
        indexName,
        locale: getLocale(this.languages, lang),
      };
    }),
    build: syncIndexes("meilisearchPlugin", input, async function (key, indexesOf) {
      // `sync()` replaces every document of the index, so the pages of all languages go in one call.
      const documents: DocumentRecord[] = [];
      for (const lang of this.languages) {
        for (const index of await indexesOf(lang)) {
          documents.push({
            ...toServiceDocument(index).document,
            locale: getLocale(this.languages, lang),
          });
        }
      }

      const { Meilisearch } = await import("meilisearch");
      await sync(new Meilisearch({ host, apiKey: key }), { indexName, documents });
    }),
  };
}
