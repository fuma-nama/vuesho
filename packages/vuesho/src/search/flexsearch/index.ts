/**
 * The FlexSearch engine: the plugin.
 *
 * @module
 */
import type { Encoder, EncoderOptions, IndexOptions } from "flexsearch";
import type { AppShape, Plugin } from "../../site/index";
import {
  createIndexRoutes,
  getIndexValues,
  type SearchOptions,
  createSearchRootProps,
} from "../plugin";
import { toDocuments } from "../engine";
import { VueshoError } from "../../site/error";
import {
  createDocument,
  createDocumentSearch,
  type FlexsearchIndex,
  type FlexsearchOptions,
} from "./engine";

/**
 * The options of an index: those of `FlexsearchOptions`, which reach the browser with a static index, or FlexSearch's
 * options of an index, like an `Encoder` of its own, which need `render: "dynamic"`.
 */
type IndexConfig = Omit<IndexOptions, "encoder" | "db" | "commit"> & {
  encoder?: FlexsearchOptions["encoder"] | EncoderOptions | Encoder;
};

// The options a static index takes to the browser, as values.
const VALUES = new Set(["tokenize", "encoder", "resolution"]);

export interface FlexsearchPluginOptions<C extends AppShape = AppShape> extends SearchOptions<C> {
  /** The index options for every language. */
  document?: IndexConfig;
  /** The index options for a language, by key, over `document`, like `{ ja: { encoder: "CJK" } }`. */
  languages?: Partial<Record<C["lang"], IndexConfig>>;
}

/**
 * Search with FlexSearch, the default engine of Fumapress: every part of a word matches, and queries are fast on a
 * large index. It brings its dialog, in `vuesho/theme/search/flexsearch`.
 */
export function flexsearchPlugin<C extends AppShape = AppShape>({
  document: shared,
  languages,
  ...options
}: FlexsearchPluginOptions<NoInfer<C>> = {}): Plugin<C> {
  return {
    name: "flexsearch",
    theme: "vuesho/theme/search/flexsearch",
    rootProps: createSearchRootProps(options, function () {
      return getIndexValues(this, options);
    }),
    routes(fns) {
      createIndexRoutes(this, fns, options, async (indexes, { lang, render }) => {
        const own = (languages as Record<string, IndexConfig> | undefined)?.[lang];
        const config = own || shared ? { ...shared, ...own } : undefined;

        // A static index takes its options to the browser, as values.
        if (
          render === "static" &&
          config &&
          !Object.entries(config).every(
            ([key, value]) => VALUES.has(key) && (key !== "encoder" || typeof value === "string"),
          )
        ) {
          throw new VueshoError(
            'Only `tokenize`, `resolution` and the name of an `encoder` of `flexsearchPlugin()` reach the browser with a static index: set `render: "dynamic"` to search on the server, or leave the other options out.',
          );
        }

        const document = createDocument(config);
        for (const [key, doc] of toDocuments(await indexes()).entries()) document.add(key, doc);

        return {
          export(): FlexsearchIndex {
            const raw: Record<string, string> = {};
            document.export((key, data) => {
              raw[key] = data;
            });

            return { raw, ...(config && { options: config as FlexsearchOptions }) };
          },
          search: createDocumentSearch(document),
        };
      });
    },
  };
}
