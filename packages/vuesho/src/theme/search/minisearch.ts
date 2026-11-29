import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog } from "./dialog";
import { useIndexSearch } from "./use-index-search";

/** The theme of `minisearchPlugin()`. */
export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog((props, tag) =>
      useIndexSearch(props, tag, { client: () => import("vuesho/search/minisearch/client") }),
    ),
  },
} satisfies PluginTheme;
