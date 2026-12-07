import {
  computed,
  onMounted,
  ref,
  shallowRef,
  toValue,
  unref,
  watch,
  type ComponentPublicInstance,
  type ComputedRef,
  type MaybeRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import type { Root } from "hast";
import type { SortedResult } from "vuesho/search";
import { buildRegexFromQuery } from "./highlight";

type Awaitable<T> = T | Promise<T>;

export interface UseSearchFunctionOptions {
  /**
   * How long to wait after typing before searching, in milliseconds.
   *
   * @defaultValue 100
   */
  delayMs?: number;

  /**
   * Searches even when the query is empty.
   *
   * @defaultValue false
   */
  allowEmpty?: boolean;
}

export interface SearchResultRecord extends SortedResult {
  /** The parsed `content`. */
  hastContent: Root;
}

export interface SearchResultTable {
  type: "table";
  /** The id of the table's first row. */
  id: string;
  columns: number;
  /** Tables like the props of a type table have no header. */
  header?: Root;
  rows: SearchResultRecord[];
}

export type SearchResultItem = SearchResultRecord | SearchResultTable;

export interface SearchResult {
  /** The query that was searched for. */
  query: string;
  items: SearchResultItem[];
}

export interface UseSearchFunctionReturn {
  search: Ref<string>;
  onSearchChange: (search: string) => void;
  /** Whether a search for `search` is pending. */
  isLoading: ComputedRef<boolean>;
  /** The result of the last successful search, or `undefined` when nothing was searched. */
  data: ComputedRef<SearchResult | undefined>;
  /** The error of the last search, if it failed. `data` keeps the result of the search before. */
  error: ComputedRef<Error | undefined>;
}

type Run = (query: string) => Awaitable<SortedResult[]>;

interface State {
  query: string;
  run?: unknown;
  data?: SearchResult;
  error?: Error;
}

const idle: State = { query: "" };

/**
 * The base of the search composables, for search engines that have none.
 *
 * @param run - The search function. A change of it runs the search again.
 * @param options - A change of them applies at once.
 */
export function useSearchFunction(
  run: MaybeRef<Run>,
  options: MaybeRefOrGetter<UseSearchFunctionOptions> = {},
): UseSearchFunctionReturn {
  const search = ref("");
  const state = shallowRef(idle);
  const empty = computed(() => search.value.length === 0 && !toValue(options).allowEmpty);

  onMounted(() => {
    watch(
      [search, empty, () => toValue(options).delayMs ?? 100, () => unref(run)] as const,
      ([search, empty, delayMs, run], _, onCleanup) => {
        if (empty) {
          state.value = idle;
          return;
        }

        let active = true;
        const timer = setTimeout(async () => {
          try {
            const [results, { parseResults }] = await Promise.all([run(search), import("./parse")]);
            if (active) {
              state.value = {
                query: search,
                run,
                data: { query: search, items: parseResults(results) },
              };
            }
          } catch (error) {
            if (active) state.value = { ...state.value, query: search, run, error: error as Error };
          }
        }, delayMs);

        onCleanup(() => {
          active = false;
          clearTimeout(timer);
        });
      },
      { immediate: true },
    );
  });

  return {
    search,
    onSearchChange: (value) => {
      search.value = value;
    },
    isLoading: computed(
      () => !empty.value && (state.value.query !== search.value || state.value.run !== unref(run)),
    ),
    data: computed(() => state.value.data),
    error: computed(() => state.value.error),
  };
}

/**
 * Highlights the matches of `query` in the text of an element with the CSS Custom Highlight API. Style them with
 * `::highlight(fd-search)`.
 *
 * Text in elements with `data-highlight-ignore` is skipped. The highlights stay when the element moves, but not when
 * its text changes, so give the element a new `key` in that case.
 *
 * @returns A function ref for the element
 */
export function useHighlightQuery(query: MaybeRefOrGetter<string>) {
  const target = shallowRef<Element | null>(null);

  watch(
    [target, () => toValue(query)] as const,
    ([element, query], _, onCleanup) => {
      const regex = buildRegexFromQuery(query);
      if (!element || !regex || typeof Highlight === "undefined") return;

      let highlight = CSS.highlights.get("fd-search");
      if (!highlight) CSS.highlights.set("fd-search", (highlight = new Highlight()));

      const walker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        (node) => {
          if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
          return node.hasAttribute("data-highlight-ignore")
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP;
        },
      );
      const ranges: StaticRange[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        for (const match of node.data.matchAll(regex)) {
          const range = new StaticRange({
            startContainer: node,
            startOffset: match.index,
            endContainer: node,
            endOffset: match.index + match[0].length,
          });
          highlight.add(range);
          ranges.push(range);
        }
      }

      onCleanup(() => {
        for (const range of ranges) highlight.delete(range);
      });
    },
    { flush: "post" },
  );

  return (element: Element | ComponentPublicInstance | null) => {
    target.value = element instanceof Element ? element : null;
  };
}
