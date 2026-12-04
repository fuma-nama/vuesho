/**
 * Search with Algolia: the plugin, which gives the dialog its index and fills the index from a build.
 *
 * @module
 */
import { sync, type DocumentRecord } from "fumadocs-core/search/algolia";
import type { AppShape, Plugin } from "vuesho/config";
import {
  type SearchOptions,
  createSearchRootProps,
  toServiceDocument,
  syncIndexes,
} from "vuesho/search";
import type { AlgoliaValues } from "./theme/types";

export interface AlgoliaPluginOptions<C extends AppShape = AppShape> extends Omit<
  SearchOptions<C>,
  "render" | "delayMs"
> {
  /** The Algolia application ID. */
  appId: string;
  /** A search-only API key, which the dialog uses. */
  apiKey: string;
  /** The index, or on a site with languages the prefix for each language's index, like `docs_cn`. */
  indexName: string;
  /**
   * An API key that can write the index, like `process.env.ALGOLIA_WRITE_API_KEY`. Each build replaces the index's
   * records with the site's pages. Without it, the site searches an index you fill yourself.
   */
  writeApiKey?: string;
  /** Shows the "Powered by Algolia" label, which the free plan requires. @defaultValue false */
  showAlgolia?: boolean;
}

/**
 * Search with Algolia, a hosted search service: the dialog searches the index with the search key, and a build with
 * `writeApiKey` fills the index with the pages, as `sync()` of Fumadocs does.
 */
export function algoliaPlugin<C extends AppShape = AppShape>(
  input: AlgoliaPluginOptions<NoInfer<C>>,
): Plugin<C> {
  const { appId, apiKey, indexName, showAlgolia } = input;
  const getIndexName = (languages: readonly string[], lang: string) =>
    languages.length > 1 ? `${indexName}_${lang}` : indexName;

  return {
    name: "algolia",
    theme: "@vuesho/algolia/theme",
    stylesheet: "@vuesho/algolia/css/algolia.css",
    rootProps: createSearchRootProps(input, function (lang): AlgoliaValues {
      return {
        appId,
        apiKey,
        indexName: getIndexName(this.languages, lang),
        showAlgolia,
      };
    }),
    build: syncIndexes("algoliaPlugin", input, async function (key, indexesOf) {
      const { algoliasearch } = await import("algoliasearch");
      const client = algoliasearch(appId, key);

      for (const lang of this.languages) {
        const documents: DocumentRecord[] = (await indexesOf(lang)).map((index) => {
          const { id, extra, document } = toServiceDocument(index);

          return {
            ...document,
            _id: id,
            // A facet of Algolia matches a value of a list too.
            tag: document.tag as string | undefined,
            // The other fields `buildIndex` returns, which `sync()` adds to each record of the page.
            extra_data: extra,
          };
        });

        await sync(client, { indexName: getIndexName(this.languages, lang), documents });
      }
    }),
  };
}
