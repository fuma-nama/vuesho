import { h } from "vue";
import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog, useIndexSearch } from "vuesho/theme";

/** The theme of `mixedbreadPlugin()`. */
export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog(useIndexSearch),
    "search-footer": () =>
      h(
        "a",
        {
          href: "https://mixedbread.com",
          rel: "noreferrer noopener",
          class: "ms-auto text-xs text-fd-muted-foreground",
        },
        "Search powered by Mixedbread",
      ),
  },
} satisfies PluginTheme;
