import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog, useIndexSearch } from "vuesho/theme";

export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog((props, tag) =>
      useIndexSearch(props, tag, { client: () => import("./engine") }),
    ),
  },
} satisfies PluginTheme;
