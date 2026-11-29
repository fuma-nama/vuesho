import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog } from "./dialog";
import { useIndexSearch } from "./use-index-search";

/** The theme of `flexsearchPlugin()`. */
export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog((props, tag) =>
      useIndexSearch(props, tag, { client: () => import("vuesho/search/flexsearch/client") }),
    ),
  },
} satisfies PluginTheme;
