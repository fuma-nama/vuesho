/**
 * Search with Mixedbread: the plugin, which searches the store on the server and fills it from a build.
 *
 * @module
 */
import type Mixedbread from "@mixedbread/sdk";
import type { ScoredTextInputChunk } from "@mixedbread/sdk/resources/stores";
import {
  createMixedbreadSearchAPI,
  sync,
  type DocumentRecord,
} from "fumadocs-core/search/mixedbread";
import type { AppShape, Plugin } from "vuesho/config";
import {
  createIndexRoutes,
  type SearchOptions,
  createSearchRootProps,
  getIndexValues,
  toServiceDocument,
  syncIndexes,
} from "vuesho/search";
import type { SortedResult } from "vuesho/search";

// The type of a chunk is written out instead of taken from Fumadocs, whose types of `transform` bring the types of
// React and of mdast into the declarations of the package.

/** A chunk that a search found: the title, a heading or a text of a page, as a build uploads them. */
type FoundChunk = ScoredTextInputChunk & {
  /** The metadata of the file of the page. */
  metadata: {
    title: string;
    url: string;
    breadcrumbs?: string[];
    tags: string[];
    locale?: string;
    hash: string;
  };
  /** The metadata of the chunk: what it is, and the id of the heading it is under. */
  generated_metadata: { kind: "page" | "heading" | "text"; heading?: string; table?: string };
};

export interface MixedbreadPluginOptions<C extends AppShape = AppShape> extends Omit<
  SearchOptions<C>,
  "render" | "delayMs"
> {
  /** The ID or name of the store that holds the pages. On a site with languages, it holds every language's pages. */
  storeIdentifier: string;
  /**
   * An API key that can search the store. Defaults to the `MXBAI_API_KEY` environment variable. The server searches
   * with it, so it never reaches the browser.
   */
  apiKey?: string;
  /**
   * An API key that can write the store, like `process.env.MXBAI_WRITE_API_KEY`. Each build uploads the changed pages
   * and deletes the removed ones. Without it, the site searches a store you fill yourself.
   */
  writeApiKey?: string;
  /** The most results a search returns, which a request's `limit` can only lower. @defaultValue 10 */
  topK?: number;
  /** Ranks the results again for relevance, which adds latency. */
  rerank?: boolean;
  /** Rewrites the query for better results, which adds latency. */
  rewriteQuery?: boolean;
  /** The lowest score a result can have. */
  scoreThreshold?: number;
  /** Turns the chunks a search found into results, like for a store you fill yourself in another shape. */
  transform?: (results: FoundChunk[], query: string) => SortedResult[];
  /**
   * How long the dialog waits after a keystroke before it searches, in ms. Each search is a request to Mixedbread.
   *
   * @defaultValue 300
   */
  delayMs?: number;
}

const serverRoutes = { render: "dynamic" } as const;

/**
 * Search with Mixedbread, a hosted semantic search, which finds pages by meaning: the server searches the store with
 * `apiKey`, so the site needs a server, and a build with `writeApiKey` fills the store with the pages.
 */
export function mixedbreadPlugin<C extends AppShape = AppShape>(
  input: MixedbreadPluginOptions<NoInfer<C>>,
): Plugin<C> {
  const { storeIdentifier, apiKey, topK, rerank, rewriteQuery, scoreThreshold, transform } = input;
  const delayMs = input.delayMs ?? 300;
  const getLocale = (languages: readonly string[], lang: string) =>
    languages.length > 1 ? lang : undefined;

  const createClient = async (key: string | undefined): Promise<Mixedbread> => {
    const { default: Mixedbread } = await import("@mixedbread/sdk");
    return new Mixedbread({ apiKey: key });
  };

  return {
    name: "mixedbread",
    theme: "@vuesho/mixedbread/theme",
    rootProps: createSearchRootProps({ ...input, delayMs }, function () {
      return getIndexValues(this, serverRoutes);
    }),
    routes(fns) {
      createIndexRoutes(this, fns, serverRoutes, async (_, { lang }) => {
        const api = createMixedbreadSearchAPI({
          client: await createClient(apiKey),
          storeIdentifier,
          topK,
          rerank,
          rewriteQuery,
          scoreThreshold,
          transform,
        });
        const locale = getLocale(this.languages, lang);

        return {
          search: (query, { tag, limit }) => api.search(query, { tag, locale, limit }),
          export: () => api.export(),
        };
      });
    },
    build: syncIndexes("mixedbreadPlugin", input, async function (key, indexesOf) {
      // `sync()` deletes the files it isn't given, so every language goes in one call.
      const documents: DocumentRecord[] = [];
      for (const lang of this.languages) {
        for (const index of await indexesOf(lang)) {
          documents.push({
            ...toServiceDocument(index).document,
            locale: getLocale(this.languages, lang),
          });
        }
      }

      await sync(await createClient(key), { storeIdentifier, documents });
    }),
  };
}
