/**
 * The MiniSearch engine, the search of `recommendedPreset()`: the plugin.
 *
 * @module
 */
import type { AppShape, Plugin } from "../../site/index";
import { VueshoError } from "../../site/error";
import {
  createIndexRoutes,
  getIndexValues,
  type SearchOptions,
  createSearchRootProps,
} from "../plugin";
import { toDocuments } from "../engine";
import type { MiniSearchIndex } from "./engine";

export interface MiniSearchPluginOptions<C extends AppShape = AppShape> extends SearchOptions<C> {
  /**
   * A module whose default export stems the words of the pages and of each query, like `(word, lang) => stem(word)`:
   * it receives a word in lowercase and the language tag of its index, and returns its stem. It is a package export or
   * a path from the project root, like `/src/search-stemmer.ts`, which the server and the browser both import.
   */
  stemmer?: string;
}

/**
 * Search with MiniSearch, the engine of VitePress's local search: the words of every language without config, matches
 * by prefix and with typos, and a stemmer of a module. It brings its dialog, in `vuesho/theme/search/minisearch`.
 */
export function minisearchPlugin<C extends AppShape = AppShape>({
  stemmer,
  ...options
}: MiniSearchPluginOptions<NoInfer<C>> = {}): Plugin<C> {
  return {
    name: "minisearch",
    theme: "vuesho/theme/search/minisearch",
    ...(stemmer !== undefined && {
      vitePlugins: () =>
        import("../vite").then((vite) =>
          vite.engineModulesPlugin("#vuesho/minisearch-modules", "minisearchPlugin", { stemmer }),
        ),
    }),
    rootProps: createSearchRootProps(options, function () {
      return getIndexValues(this, options);
    }),
    routes(fns) {
      createIndexRoutes(this, fns, options, async (indexes, { lang }) => {
        // MiniSearch is imported on the first index, so a server loads it only where it indexes.
        const [engine, modules, pages] = await Promise.all([
          import("./engine"),
          import("#vuesho/minisearch-modules"),
          indexes(),
        ]);

        if (stemmer !== undefined && modules.default === undefined) {
          throw new VueshoError(
            "`stemmer` of `minisearchPlugin()` names a module, which the Vite plugin of Vuesho gives the server: run the site with `vuesho dev`, `vuesho build` or its built server.",
          );
        }

        // The language tag, which splits the words of a language as its readers write them.
        const tag = this.getSite(lang).lang;
        const index = engine.createIndex(tag, toDocuments(pages));

        return {
          export: (): MiniSearchIndex => ({ lang: tag, index: index.toJSON() }),
          search: engine.createIndexSearch(index),
        };
      });
    },
  };
}
