/**
 * Search with Typesense: the plugin, which gives the dialog its collection and fills the collection from a build.
 *
 * @module
 */
import type { AppShape, Plugin } from "vuesho/config";
import { type SearchOptions, createSearchRootProps, syncIndexes } from "vuesho/search";
import { replaceCollection, toRecords } from "./sync";
import type { ConfigurationOptions } from "typesense";
import type { TypesenseValues } from "./theme";

export interface TypesensePluginOptions<C extends AppShape = AppShape> extends Omit<
  SearchOptions<C>,
  "render"
> {
  /** The server's or cluster's nodes, like `[{ url: "https://xyz.a1.typesense.net" }]`. */
  nodes: ConfigurationOptions["nodes"];
  /** A search-only key, which the dialog uses. */
  apiKey: string;
  /**
   * The collection for the pages: an alias that each build points at a new collection. On a site with languages, each
   * language has its own, named after it, like `docs_cn`.
   */
  collectionName: string;
  /**
   * An admin key, like `process.env.TYPESENSE_ADMIN_API_KEY`. Each build replaces the collection with the site's pages
   * and keeps its synonyms and curations. Without it, the site searches a collection you fill yourself.
   */
  writeApiKey?: string;
}

/**
 * Search with Typesense, an open-source search engine that you host or run on Typesense Cloud: the dialog searches the
 * collection of its language with the search key, and a build with `writeApiKey` fills it with the pages, in the shape
 * of `typesense-fumadocs-adapter`.
 */
export function typesensePlugin<C extends AppShape = AppShape>(
  input: TypesensePluginOptions<NoInfer<C>>,
): Plugin<C> {
  const { nodes, apiKey, collectionName } = input;
  const getCollectionName = (languages: readonly string[], lang: string) =>
    languages.length > 1 ? `${collectionName}_${lang}` : collectionName;

  return {
    name: "typesense",
    theme: "@vuesho/typesense/theme",
    rootProps: createSearchRootProps(input, function (lang): TypesenseValues {
      return {
        nodes,
        apiKey,
        collectionName: getCollectionName(this.languages, lang),
      };
    }),
    build: syncIndexes("typesensePlugin", input, async function (key, indexesOf) {
      const { Client } = await import("typesense");
      const client = new Client({ nodes, apiKey: key });

      for (const lang of this.languages) {
        await replaceCollection(client, {
          name: getCollectionName(this.languages, lang),
          // Typesense splits the words of a field by the language of its code, like `zh` for `zh-CN`.
          locale: this.getSite(lang).lang.split("-")[0]!.toLowerCase(),
          records: (await indexesOf(lang)).flatMap(toRecords),
        });
      }
    }),
  };
}
