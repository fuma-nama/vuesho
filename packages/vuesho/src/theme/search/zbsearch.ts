import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog } from "./dialog";
import { useIndexSearch } from "./use-index-search";

/** The theme of `zbsearchPlugin()`. */
const theme: PluginTheme = {
  slots: {
    "search-dialog": defineDefaultSearchDialog((props, tag) =>
      useIndexSearch(props, tag, { client: () => import("vuesho/search/zbsearch/client") }),
    ),
  },
};

export default theme;
