/**
 * The ZBSearch engine: the plugin. `zbsearch` is an optional peer, which only the entries of this engine import.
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
import type { ZBSearchIndex, ZBSearchOptions } from "./engine";

/** Either the language of the tokenizer or the tokenizer itself, which has its language in it. */
type TokenizerOptions =
  | {
      /**
       * The tokenizer's language, a name ZBSearch knows, like `english`, which sets how it splits text into words. It
       * brings no stemmer or stop words; `tokenizer` sets those.
       *
       * @defaultValue "multilingual", the words of every language by `Intl.Segmenter`
       */
      language?: string;
      tokenizer?: never;
    }
  | {
      language?: never;
      /**
       * A module whose default export is the database's tokenizer, instead of `language`: a ZBSearch tokenizer config,
       * like `{ language: "english", stemming: true }`, or a custom tokenizer. It is a package export or a path from the
       * project root, like `/src/search-tokenizer.ts`, which the server and the browser both import.
       */
      tokenizer: string;
    };

export type ZBSearchPluginOptions<C extends AppShape = AppShape> = SearchOptions<C> &
  TokenizerOptions & {
    /** The search options, on the server and in the browser. */
    search?: ZBSearchOptions;
    /**
     * A module whose default export is the components of the database and its plugins, which the server and the browser
     * both import, like `tokenizer`.
     */
    components?: string;
    /**
     * A module whose default export is a list of database plugins, which the server and the browser both import, like
     * `tokenizer`. With plugins, the schema has `embeddings`, a `vector[512]` that a plugin can fill, and a search
     * takes `mode: "vector"`.
     */
    plugins?: string;
  };

/**
 * Search with ZBSearch, the default engine of Fumadocs: the words of every language without config, matches by
 * prefix, and a tokenizer with a stemmer. It brings its dialog, in `vuesho/theme/search/zbsearch`.
 */
export function zbsearchPlugin<C extends AppShape = AppShape>({
  language,
  tokenizer,
  search,
  components,
  plugins,
  ...options
}: ZBSearchPluginOptions<NoInfer<C>> = {}): Plugin<C> {
  const modules = { tokenizer, components, plugins };
  const named = Object.values(modules).some((module) => module !== undefined);

  return {
    name: "zbsearch",
    theme: "vuesho/theme/search/zbsearch",
    ...(named && {
      vitePlugins: () =>
        import("../vite").then((vite) =>
          vite.engineModulesPlugin("#vuesho/zbsearch-database", "zbsearchPlugin", modules),
        ),
    }),
    rootProps: createSearchRootProps(options, function () {
      return getIndexValues(this, options);
    }),
    routes(fns) {
      createIndexRoutes(this, fns, options, async (indexes) => {
        const [zbsearch, engine, database, pages] = await Promise.all([
          import("zbsearch"),
          import("./engine"),
          import("#vuesho/zbsearch-database"),
          indexes(),
        ]);

        if (named && database.default === undefined) {
          throw new VueshoError(
            "`tokenizer`, `components` and `plugins` of `zbsearchPlugin()` name modules, which the Vite plugin of Vuesho gives the server: run the site with `vuesho dev`, `vuesho build` or its built server.",
          );
        }

        const db = engine.createDatabase(language);

        // The insert of a plugin can be async, like one that fills `embeddings`. A batch has the size of the default
        // of `insertMultiple()`, so a site without plugins indexes as it does with it.
        await zbsearch.insertMultipleAsync(db, toDocuments(pages) as never, { batchSize: 1000 });

        // The index is complete, so its compact segments take less memory and a smaller export. Custom components of
        // the index can't be frozen.
        try {
          zbsearch.freeze(db);
        } catch (error) {
          if ((error as { code?: unknown }).code !== "FREEZE_NOT_SUPPORTED") throw error;
        }

        return {
          export: (): ZBSearchIndex => ({
            type: "advanced",
            ...zbsearch.save(db),
            ...(search && { search }),
          }),
          search: engine.createDatabaseSearch(db, search),
        };
      });
    },
  };
}
