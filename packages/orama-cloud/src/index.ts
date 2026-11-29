/**
 * Search with Orama Cloud: the plugin, which gives the dialog its datasource and fills the datasource from a build.
 *
 * @module
 */
import type { OramaCloudSearchParams } from "@orama/core";
import { sync } from "fumadocs-core/search/orama-cloud";
import type { AppShape, Plugin } from "vuesho/config";
import {
  type SearchOptions,
  createSearchRootProps,
  toServiceDocument,
  syncIndexes,
} from "vuesho/search";
import type { OramaCloudValues } from "./theme/types";

/**
 * An option with a value for every language, or on a site with languages, a value for each language by its key, like
 * `{ en: "…", cn: "…" }`.
 */
type PerLanguage<C extends AppShape> = string extends C["lang"]
  ? string
  : string | Record<C["lang"], string>;

/** The value of an option in a language. */
const getLocalizedValue = (value: string | Record<string, string>, lang: string): string =>
  typeof value === "string" ? value : value[lang]!;

export interface OramaCloudPluginOptions<C extends AppShape = AppShape> extends Omit<
  SearchOptions<C>,
  "render" | "delayMs"
> {
  /** The Orama Cloud project ID. */
  projectId: string;
  /** A public API key for the project, which the dialog uses. */
  apiKey: string;
  /** The datasource ID for the pages, or one per language by key on a site with languages. */
  datasource: PerLanguage<C>;
  /**
   * A private API key for the project, like `process.env.ORAMA_PRIVATE_API_KEY`. Each build replaces the datasource's
   * documents with the site's pages. Without it, the site searches a datasource you fill yourself.
   */
  writeApiKey?: string;
  /**
   * `false` uploads a build's documents to a temporary index of the datasource and leaves the live index as it is, like
   * `autoDeploy: false` in Fumadocs. @defaultValue true
   */
  deploy?: boolean;
  /** Shows the "Powered by Orama" label. @defaultValue true */
  showOrama?: boolean;
  /** Parameters for each dialog search, like `{ threshold: 0 }`, on the language's datasource. */
  searchOptions?: Partial<OramaCloudSearchParams>;
}

/**
 * Search with Orama Cloud, a hosted search service: the dialog searches the datasource of its language with the
 * public key, and a build with `writeApiKey` fills it with the pages, as `sync()` of Fumadocs does.
 */
export function oramaCloudPlugin<C extends AppShape = AppShape>(
  input: OramaCloudPluginOptions<NoInfer<C>>,
): Plugin<C> {
  const { projectId, apiKey, datasource, deploy, showOrama, searchOptions } = input;

  return {
    name: "orama-cloud",
    theme: "@vuesho/orama-cloud/theme",
    stylesheet: "@vuesho/orama-cloud/css/orama-cloud.css",
    rootProps: createSearchRootProps(input, function (lang): OramaCloudValues {
      return {
        projectId,
        apiKey,
        datasource: getLocalizedValue(datasource, lang),
        showOrama,
        searchOptions,
      };
    }),
    build: syncIndexes("oramaCloudPlugin", input, async function (key, indexesOf) {
      const { OramaCloud } = await import("@orama/core");
      const orama = new OramaCloud({ projectId, apiKey: key });

      for (const lang of this.languages) {
        const documents = (await indexesOf(lang)).map((index) => {
          const { id, extra, document } = toServiceDocument(index);

          return {
            ...document,
            id,
            tag: document.tag as string | undefined,
            // The other fields `buildIndex` returns, which `sync()` adds to each record of the page.
            extra_data: extra,
          };
        });

        await sync(orama, {
          index: getLocalizedValue(datasource, lang),
          documents,
          autoDeploy: deploy,
        });
      }
    }),
  };
}
