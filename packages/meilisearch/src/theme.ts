import { meilisearchClient } from "fumadocs-core/search/client/meilisearch";
import { computed, h, toValue, type MaybeRefOrGetter } from "vue";
import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog, type SearchPluginDialogProps } from "vuesho/theme";
import { useSearchFunction, type UseSearchFunctionReturn } from "vuesho/ui/search";

/** What the plugin gives the dialog besides the options of every search plugin. */
export interface MeilisearchValues {
  host: string;
  apiKey: string;
  indexName: string;
  /** The language of the documents to search, on a site with languages. */
  locale?: string;
}

/**
 * Searches the index of `meilisearchPlugin()` with the props its dialog receives, filtered by `tag`, with the client
 * of Fumadocs: the documents of the language, grouped by page. The client of Meilisearch loads on the first search.
 */
export function useMeilisearch(
  props: MeilisearchValues & Pick<SearchPluginDialogProps, "delayMs">,
  tag?: MaybeRefOrGetter<string | undefined>,
): UseSearchFunctionReturn {
  const search = computed(() => {
    const { host, apiKey, indexName, locale } = props;
    const selected = toValue(tag);

    const client = import("meilisearch").then(({ Meilisearch }) =>
      meilisearchClient({
        client: new Meilisearch({ host, apiKey }),
        indexName,
        locale,
        tag: selected,
      }),
    );

    return async (query: string) => (await client).search(query);
  });

  return useSearchFunction(search, { delayMs: props.delayMs });
}

/** The theme of `meilisearchPlugin()`. */
export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog(useMeilisearch),
    "search-footer": () =>
      h(
        "a",
        {
          href: "https://www.meilisearch.com",
          rel: "noreferrer noopener",
          class: "ms-auto text-xs text-fd-muted-foreground",
        },
        "Search powered by Meilisearch",
      ),
  },
} satisfies PluginTheme;
