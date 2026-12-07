import { computed, toValue, type MaybeRefOrGetter } from "vue";
import type { OramaCloud, OramaCloudSearchParams } from "@orama/core";
import type { SortedResult } from "vuesho/search";
import { type UseSearchFunctionOptions, useSearchFunction } from "vuesho/ui/search";
import { removeUndefined } from "./remove-undefined";

/** The record of the index, which the plugin fills and the dialog reads. */
export interface OramaIndex {
  id: string;

  title: string;
  url: string;

  tag?: string;

  /** The id of the page, used to group results. */
  page_id: string;

  /** The content of the heading. */
  section?: string;

  breadcrumbs?: string[];

  /** The anchor id of the heading. */
  section_id?: string;

  content: string;
  table?: string;
}

interface CrawlerIndex {
  path: string;
  title: string;
  content: string;
  section: string;
  category: string;
}

export interface OramaCloudOptions {
  client: OramaCloud;
  /**
   * The type of your index.
   *
   * Set it to `crawler` if you use the crawler instead of the JSON index with the schema that `@vuesho/orama-cloud` syncs.
   */
  index?: "default" | "crawler";

  params?: Partial<OramaCloudSearchParams>;

  /** Filters the results by tag. */
  tag?: string;

  /**
   * @deprecated It never had an effect: each language has its own index, which `params.datasources` searches.
   */
  locale?: string;
}

async function searchOramaCloud(
  options: OramaCloudOptions,
  query: string,
): Promise<SortedResult[]> {
  const { index = "default", client, params: extraParams, tag } = options;
  const list: SortedResult[] = [];

  if (index === "crawler") {
    const result = await client.search({
      datasources: [],
      ...extraParams,
      term: query,
      where: {
        category: tag
          ? {
              eq: tag.slice(0, 1).toUpperCase() + tag.slice(1),
            }
          : undefined,
        ...extraParams?.where,
      },
      limit: 10,
    });
    if (!result) return list;

    for (const hit of result.hits) {
      const doc = hit.document as unknown as CrawlerIndex;

      list.push(
        {
          id: hit.id,
          type: "page",
          content: doc.title,
          url: doc.path,
        },
        {
          id: "page" + hit.id,
          type: "text",
          content: doc.content,
          url: doc.path,
        },
      );
    }

    return list;
  }

  const result = await client.search({
    datasources: [],
    properties: ["title", "section", "content"],
    ...extraParams,
    term: query,
    limit: 20,
    where: removeUndefined({
      tag,
      ...extraParams?.where,
    }),
    groupBy: {
      properties: ["page_id"],
      max_results: 7,
      ...extraParams?.groupBy,
    },
  });
  if (!result || !result.groups) return list;

  for (const item of result.groups) {
    let addedHead = false;

    for (const hit of item.result) {
      const doc = hit.document as unknown as OramaIndex;

      if (!addedHead) {
        list.push({
          id: doc.page_id,
          type: "page",
          content: doc.title,
          breadcrumbs: doc.breadcrumbs,
          url: doc.url,
        });
        addedHead = true;
      }

      list.push({
        id: doc.id,
        content: doc.content,
        type: doc.content === doc.section ? "heading" : "text",
        url: doc.section_id ? `${doc.url}#${doc.section_id}` : doc.url,
        table: doc.table,
      });
    }
  }

  return list.length > 80 ? list.slice(0, 80) : list;
}

/** It searches again when its options change. */
export function useOramaCloudSearch(
  options: MaybeRefOrGetter<OramaCloudOptions & UseSearchFunctionOptions>,
) {
  const run = computed(() => {
    const current = toValue(options);
    return (query: string) => searchOramaCloud(current, query);
  });
  return useSearchFunction(run, options);
}
