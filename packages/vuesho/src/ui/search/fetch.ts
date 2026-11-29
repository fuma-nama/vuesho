import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useSite, addBasePath } from "vuesho/client";
import type { SortedResult } from "vuesho/search";
import { type UseSearchFunctionOptions, useSearchFunction } from "./use-search";

export interface FetchOptions {
  /**
   * The route of the search endpoint. It can be an absolute URL.
   *
   * @defaultValue the search API of the site in `locale`, `/_vuesho/search/<locale>`
   */
  api?: string;

  /** Filters the results by one or more tags. */
  tag?: string | string[];

  /** Filters the results by locale. */
  locale?: string;

  cache?: Map<string, SortedResult[]>;
}

const globalCache = new Map<string, SortedResult[]>();

/** Searches the search API, by default the site's in `locale`, and keeps the results by URL. */
async function searchFetch(
  {
    locale,
    // The search plugins serve the search API of each language at a path of its own.
    api = addBasePath(`/_vuesho/search/${locale}`),
    tag,
    cache = globalCache,
  }: FetchOptions,
  query: string,
): Promise<SortedResult[]> {
  const url = new URL(api, window.location.origin);
  url.searchParams.set("query", query);
  if (locale) url.searchParams.set("locale", locale);
  if (tag) url.searchParams.set("tag", Array.isArray(tag) ? tag.join(",") : tag);

  const key = url.toString();
  const cached = cache.get(key);
  if (cached) return cached;

  const res = await fetch(url);
  if (!res.ok) throw new Error(await res.text());
  const result = (await res.json()) as SortedResult[];
  cache.set(key, result);
  return result;
}

/**
 * Searches with the search server, or an API of the same format. `locale` defaults to the language of the page. It
 * searches again when its options change.
 */
export function useFetchSearch(
  options: MaybeRefOrGetter<FetchOptions & UseSearchFunctionOptions> = {},
) {
  const { lang } = useSite();
  const run = computed(() => {
    const current = toValue(options);
    const withLocale = { ...current, locale: current.locale ?? lang.value };
    return (query: string) => searchFetch(withLocale, query);
  });
  return useSearchFunction(run, options);
}
