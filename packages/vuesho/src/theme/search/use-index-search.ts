import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useSite, addBasePath } from "vuesho/client";
import { VueshoError } from "vuesho/internal";
import type { IndexValues, SearchFunction, StaticSearch } from "vuesho/search";
import type { SortedResult } from "vuesho/search";
import { useSearchFunction, type UseSearchFunctionReturn } from "../../ui/search";
import type { SearchPluginDialogProps } from "./dialog";

/** Where the index routes of an engine are: their path, and the module the browser searches a static index with. */
export interface IndexRoutes {
  /**
   * The path of the routes, as `createIndexRoutes()` of the engine creates them. @defaultValue "/_vuesho/search", the
   * routes of the built-in engines
   */
  path?: string;
  client?: () => Promise<{ default: StaticSearch }>;
}

/**
 * Creates the search of the index routes of an engine in a language. With `fetch`, the server searches, so it fetches
 * the results of the search API, `<path>/<lang>`. With `static`, the browser searches the index, `<path>/<lang>.json`,
 * with the module of the engine that `client` imports, and loads both on the first search of the index, and again after
 * a failure.
 */
export function createIndexSearch({ path = "/_vuesho/search", client }: IndexRoutes = {}): (
  values: IndexValues,
  lang: string,
) => Promise<SearchFunction> {
  // By language, since a search that stays, like the dialog, searches the index of the language the reader goes to.
  const engines = new Map<string, Promise<SearchFunction>>();
  // The results of the search API by URL, so a query searched again needs no request.
  const results = new Map<string, SortedResult[]>();

  return async ({ type }, lang) => {
    if (type === "fetch") {
      const api = addBasePath(`${path}/${lang}`);
      return async (query, { tag, limit, mode }) => {
        const url = new URL(api, location.origin);
        url.searchParams.set("query", query);
        if (tag?.length) url.searchParams.set("tag", tag.join(","));
        if (limit !== undefined) url.searchParams.set("limit", String(limit));
        if (mode) url.searchParams.set("mode", mode);

        const cached = results.get(url.href);
        if (cached) return cached;
        const response = await fetch(url);
        if (!response.ok) throw new Error(await response.text());
        const result = (await response.json()) as SortedResult[];
        results.set(url.href, result);

        return result;
      };
    }

    const index = addBasePath(`${path}/${lang}.json`);
    if (!client) {
      throw new VueshoError(
        `The search index "${index}" is searched in the browser: give the module of its engine, \`client\`.`,
      );
    }

    const loaded = engines.get(index);
    if (loaded) return loaded;

    const loading = (async () => {
      const [response, engine] = await Promise.all([fetch(index), client()]);
      if (!response.ok) {
        throw new VueshoError(`The search index "${index}" failed to load: ${response.status}`);
      }

      return engine.default(await response.json());
    })();

    // A failed load is tried again on the next search.
    loading.catch(() => {
      if (engines.get(index) === loading) engines.delete(index);
    });

    engines.set(index, loading);
    return loading;
  };
}

/**
 * The search of the dialog of an engine with an index, filtered by `tag`, in the language of the page: it fetches the
 * results of the search API, or searches the index in the browser, as `createIndexSearch()` does. `props` are the props
 * of the dialog, with the values of the index routes.
 */
export function useIndexSearch(
  props: IndexValues & Pick<SearchPluginDialogProps, "delayMs">,
  tag?: MaybeRefOrGetter<string | undefined>,
  routes?: IndexRoutes,
): UseSearchFunctionReturn {
  const searchOf = createIndexSearch(routes);
  const { lang } = useSite();

  const run = computed(() => {
    const { type } = props;
    const at = lang.value;
    const selected = toValue(tag);
    const tags = selected ? [selected] : undefined;

    return async (query: string) => {
      const search = await searchOf({ type }, at);
      return search(query, { tag: tags });
    };
  });

  return useSearchFunction(run, () => ({ delayMs: props.delayMs }));
}
