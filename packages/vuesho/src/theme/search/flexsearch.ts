import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog } from "./dialog";
import { useIndexSearch } from "./use-index-search";

/** The theme of `flexsearchPlugin()`. */
const theme: PluginTheme = {
  slots: {
    "search-dialog": defineDefaultSearchDialog((props, tag) =>
      useIndexSearch(props, tag, { client: () => import("vuesho/search/flexsearch/client") }),
    ),
  },
};

export default theme;
