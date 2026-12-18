// Ported from `packages/core/src/search/client/meilisearch.ts` of Fumadocs.
import type { MeilisearchDocument } from "fumadocs-core/search/meilisearch";
import { computed, h, toValue, type MaybeRefOrGetter } from "vue";
import type { PluginTheme } from "vuesho/client";
import type { SortedResult } from "vuesho/search";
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

/** Searches the index of `meilisearchPlugin()` with the props its dialog receives, filtered by `tag`. */
export function useMeilisearch(
  props: MeilisearchValues & Pick<SearchPluginDialogProps, "delayMs">,
  tag?: MaybeRefOrGetter<string | undefined>,
): UseSearchFunctionReturn {
  const search = computed(() => {
    const { host, apiKey, indexName, locale } = props;
    const selected = toValue(tag);

    const filter: string[] = [];
    if (locale) filter.push(`locale = ${JSON.stringify(locale)}`);
    if (selected) filter.push(`tag = ${JSON.stringify(selected)}`);

    const index = import("meilisearch").then(({ Meilisearch }) =>
      new Meilisearch({ host, apiKey }).index<MeilisearchDocument>(indexName),
    );

    return async (query: string): Promise<SortedResult[]> => {
      if (!query.trim()) return [];

      const { hits } = await (await index).search(query, { filter, limit: 20 });
      const groups = new Map<string, SortedResult[]>();

      for (const hit of hits) {
        let group = groups.get(hit.url);
        if (!group) {
          group = [
            {
              id: hit.url,
              type: "page",
              content: hit.title,
              breadcrumbs: hit.breadcrumbs,
              url: hit.url,
            },
          ];
          groups.set(hit.url, group);
        }

        if (hit.type === "page") continue;
        group.push({
          id: hit.id.toString(),
          type: hit.type,
          content: hit.content,
          url: hit.heading ? `${hit.url}#${hit.heading}` : hit.url,
          table: hit.table,
        });
      }

      const results: SortedResult[] = [];
      for (const group of groups.values()) results.push(...group);
      return results;
    };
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
