import { computed, h, toValue, type MaybeRefOrGetter } from "vue";
import type { ConfigurationOptions } from "typesense";
import type { PluginTheme } from "vuesho/client";
import { defineDefaultSearchDialog, type SearchPluginDialogProps } from "vuesho/theme";
import type { SortedResult } from "vuesho/search";
import { useSearchFunction, type UseSearchFunctionReturn } from "vuesho/ui/search";
import type { TypesenseRecord } from "./sync";

/** What the plugin gives the dialog besides the options of every search plugin. */
export interface TypesenseValues {
  nodes: ConfigurationOptions["nodes"];
  apiKey: string;
  /** The collection of the language, an alias of Typesense. */
  collectionName: string;
}

/**
 * Searches the collection of `typesensePlugin()` with the props its dialog receives, filtered by `tag`, as
 * `useTypesenseSearch()` of `typesense-fumadocs-adapter` does: by the title and the content, a few records per page.
 * The client of Typesense loads on the first search.
 */
export function useTypesense(
  props: TypesenseValues & Pick<SearchPluginDialogProps, "delayMs">,
  tag?: MaybeRefOrGetter<string | undefined>,
): UseSearchFunctionReturn {
  const search = computed(() => {
    const { nodes, apiKey, collectionName } = props;
    const selected = toValue(tag);

    const documents = import("typesense").then(({ Client }) =>
      new Client({ nodes, apiKey }).collections<TypesenseRecord>(collectionName).documents(),
    );

    return async (query: string): Promise<SortedResult[]> => {
      if (!query.trim()) return [];

      const collection = await documents;
      const result = await collection.search({
        q: query,
        query_by: "searchable_title,content",
        group_by: "page_id",
        group_limit: 3,
        limit: 10,
        exclude_fields: "out_of,search_time_ms",
        // A tag in backticks matches as it is written.
        filter_by: selected ? `tag:=\`${selected}\`` : undefined,
      });

      const results: SortedResult[] = [];
      const pages = new Set<string>();
      for (const { hits = [] } of result.grouped_hits ?? []) {
        for (const { document: hit } of hits) {
          if (!pages.has(hit.url)) {
            pages.add(hit.url);
            results.push({
              id: hit.url,
              type: "page",
              breadcrumbs: hit.breadcrumbs,
              url: hit.url,
              content: hit.title,
            });
          }

          results.push({
            id: hit.objectID,
            type: hit.content === hit.section ? "heading" : "text",
            url: hit.section_id ? `${hit.url}#${hit.section_id}` : hit.url,
            content: hit.content,
            table: hit.table,
          });
        }
      }

      return results;
    };
  });

  return useSearchFunction(search, { delayMs: props.delayMs });
}

/** The theme of `typesensePlugin()`. */
export default {
  slots: {
    "search-dialog": defineDefaultSearchDialog(useTypesense),
    "search-footer": () =>
      h(
        "a",
        {
          href: "https://typesense.org",
          rel: "noreferrer noopener",
          class: "ms-auto text-xs text-fd-muted-foreground",
        },
        "Search powered by Typesense",
      ),
  },
} satisfies PluginTheme;
