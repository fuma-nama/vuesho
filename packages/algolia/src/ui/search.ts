import { computed, toValue, type MaybeRefOrGetter } from "vue";
import type { Hit, LiteClient, SearchResponse } from "algoliasearch/lite";
import type { SortedResult } from "vuesho/search";
import { type UseSearchFunctionOptions, useSearchFunction } from "vuesho/ui/search";

/** The record of the index, which the plugin fills and the dialog reads. */
export interface BaseIndex {
  objectID: string;
  title: string;
  url: string;
  tag?: string;

  /** The id of the page, used for Algolia's `distinct`. */
  page_id: string;

  /** The content of the heading. */
  section?: string;

  /** The anchor id of the heading. */
  section_id?: string;

  breadcrumbs?: string[];

  content: string;
  table?: string;
}

export interface AlgoliaOptions {
  indexName: string;
  client: LiteClient;

  /** Filters the results by tag. */
  tag?: string;

  locale?: string;

  onSearch?: (
    query: string,
    tag?: string,
    locale?: string,
  ) => Promise<{
    results: SearchResponse<BaseIndex>[];
  }>;
}

function groupResults(hits: Hit<BaseIndex>[]): SortedResult[] {
  const grouped: SortedResult[] = [];
  const scannedUrls = new Set<string>();

  for (const hit of hits) {
    if (!scannedUrls.has(hit.url)) {
      scannedUrls.add(hit.url);

      grouped.push({
        id: hit.url,
        type: "page",
        breadcrumbs: hit.breadcrumbs,
        url: hit.url,
        content: hit.title,
      });
    }

    grouped.push({
      id: hit.objectID,
      type: hit.content === hit.section ? "heading" : "text",
      url: hit.section_id ? `${hit.url}#${hit.section_id}` : hit.url,
      content: hit.content,
      table: hit.table,
    });
  }

  return grouped;
}

async function searchAlgolia(options: AlgoliaOptions, query: string): Promise<SortedResult[]> {
  const { indexName, onSearch, client, locale, tag } = options;
  if (query.trim().length === 0) return [];

  const result = onSearch
    ? await onSearch(query, tag, locale)
    : await client.searchForHits<BaseIndex>({
        requests: [
          {
            type: "default",
            indexName,
            query,
            distinct: 5,
            hitsPerPage: 10,
            filters: tag ? `tag:${JSON.stringify(tag)}` : undefined,
          },
        ],
      });

  return groupResults(result.results[0]!.hits);
}

/** It searches again when its options change. */
export function useAlgoliaSearch(
  options: MaybeRefOrGetter<AlgoliaOptions & UseSearchFunctionOptions>,
) {
  const run = computed(() => {
    const current = toValue(options);
    return (query: string) => searchAlgolia(current, query);
  });
  return useSearchFunction(run, options);
}
