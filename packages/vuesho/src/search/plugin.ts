// What the search plugins share. `vuesho/search` exports what an engine of a package needs, and all of it uses only
// what any plugin has: the methods of the context, `createDataRoute()` and `createApi()`.
import { getBreadcrumbItems } from "../ui/breadcrumb";
import type { Context } from "../site/context";
import type { AppShape, LangEnv, PageEnv, RootProps, RouteFns } from "../site/plugin";
import type { Awaitable } from "../site/types";
import { toReservedPath } from "../routes/paths";
import { createCache } from "../site/cache";
import { warn } from "../site/error";
import type { SearchIndex, SearchQueryOptions, SearchServer } from "./engine";

/**
 * A page's search index, the default for a search plugin's `buildIndex`: its title and description, and the headings
 * and text of its content.
 */
export async function buildIndexDefault<C extends AppShape>(
  this: Context<C>,
  page: C["page"],
): Promise<SearchIndex> {
  const [data, structuredData] = await Promise.all([
    this.getPageData(page),
    this.getPageStructuredData(page),
  ]);

  return {
    id: page.url,
    url: page.url,
    title: data.title ?? page.url,
    description: data.description,
    structuredData: structuredData ?? { headings: [], contents: [] },
  };
}

/** The options every search plugin takes. */
export interface SearchOptions<C extends AppShape = AppShape> {
  /**
   * - `static`: the build exports each language's index, which the browser loads on the first search and searches
   *   itself, so search works on static hosting.
   * - `dynamic`: the server searches, so the browser downloads no index. The site needs a server.
   *
   * A search service has neither.
   *
   * @defaultValue `dynamic` when the content renders on demand, `static` otherwise
   */
  render?: "static" | "dynamic";
  /**
   * Leaves out a page when it returns `false`. The search indexes content pages, so `env.page` is set, and never a page
   * with `noindex`, but one shown in the fallback language, which readers of its language find there.
   */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * A page's search index, from its page data and `getPageStructuredData()` by default. Return `tag` to filter results
   * by it in the dialog, and `breadcrumbs` to replace the page tree folders the results show.
   */
  buildIndex?: (this: Context<C>, page: C["page"]) => Awaitable<SearchIndex>;
  /**
   * Search indexes added to the pages', like custom pages' or another site's: a list for every language, or a function
   * of `{ lang }` that gives each language's. `filter` and `buildIndex` don't apply to them.
   */
  additionalIndexes?:
    | SearchIndex[]
    | ((this: Context<C>, env: LangEnv<C>) => Awaitable<SearchIndex[]>);
  /** The links the dialog shows before a query, as `[name, href]`. */
  links?: [name: string, href: string][];
  /** The tags the dialog filters by, each with its shown name. A page gets its tags from `tag` in `buildIndex`. */
  tags?: { name: string; value: string }[];
  /** The tag selected when the dialog opens. */
  defaultTag?: string;
  /** Whether a reader can clear the tag. @defaultValue false */
  allowClear?: boolean;
  /** How long the dialog waits after a keystroke before it searches, in ms. @defaultValue 100 */
  delayMs?: number;
  /**
   * The keys that open the dialog when pressed together, each with how it shows: a modifier, like `Shift` or `Control`,
   * or a keyboard event's `key` as typed with the modifiers, like `?` with `Shift`. A list of keys matches any of them.
   *
   * @defaultValue ⌘ or Ctrl, and K
   */
  hotKey?: NonNullable<RootProps["search"]>["hotKey"];
}

/** The options of the search indexes of a language. */
type IndexOptions<C extends AppShape> = Pick<
  SearchOptions<C>,
  "filter" | "buildIndex" | "additionalIndexes"
>;

/**
 * A language's search indexes: those of the pages `filter` keeps, without those with `noindex` but the pages shown in
 * the fallback language, from `buildIndex`, with the page tree's breadcrumbs unless `buildIndex` gives its own, then
 * `additionalIndexes`. This is what an engine indexes, or a search service receives.
 */
export async function buildSearchIndexes<C extends AppShape>(
  ctx: Context<C>,
  lang: C["lang"],
  { filter, buildIndex = buildIndexDefault, additionalIndexes = [] }: IndexOptions<C>,
): Promise<SearchIndex[]> {
  const tree = ctx.getPageTree(lang);
  const pages = ctx
    .getPages(lang)
    .filter((page) => filter?.({ page, path: page.url, lang }) ?? true);

  // A page shown in the fallback language has `noindex` for search engines, which index the page it shows, while the
  // search of its language has no other page with its content, as in Fumadocs and Fumapress. It follows the page it
  // shows.
  const kept = await Promise.all(
    pages.map(async (page) => {
      const pageData = await ctx.getPageData(ctx.getFallbackOrigin(page) ?? page);
      return !pageData.noindex;
    }),
  );

  const [indexes, additional] = await Promise.all([
    Promise.all(
      pages
        .filter((_, i) => kept[i])
        .map(async (page) => {
          const index = await buildIndex.call(ctx, page);
          // The breadcrumb of the page, like the one of its layout: the folders and separators above it in the root
          // folder it is in, as Fumapress gives it, unless the index gives its own.
          const breadcrumbs =
            index.breadcrumbs ??
            getBreadcrumbItems(page.url, tree, { includeSeparator: true })
              .map(({ name }) => name)
              .filter((name): name is string => typeof name === "string" && name !== "");

          return breadcrumbs.length > 0 ? { ...index, breadcrumbs } : index;
        }),
    ),
    typeof additionalIndexes === "function"
      ? additionalIndexes.call(ctx, { lang })
      : additionalIndexes,
  ]);

  return [...indexes, ...additional];
}

/**
 * A search plugin's `rootProps` hook: the search options the root component reads, like `hotKey`, and in `options` the
 * dialog's props from the plugin's options, like `tags`, with what `values` returns for the language, like the index
 * route values from `getIndexValues()`.
 */
export function createSearchRootProps<C extends AppShape>(
  { links, hotKey, tags, defaultTag, allowClear, delayMs }: SearchOptions<C>,
  values?: (this: Context<C>, lang: C["lang"]) => Awaitable<object>,
): (this: Context<C>, env: LangEnv<C>) => Promise<RootProps> {
  return async function ({ lang }) {
    const own = await values?.call(this, lang);
    const options = { tags, defaultTag, allowClear, delayMs, ...own };

    return { search: { links, hotKey, options } };
  };
}

/**
 * How the browser searches the index routes of an engine: with `static`, it loads the index, `<path>/<lang>.json`, and
 * searches it with the module of the engine, and with `fetch`, it fetches the results of the search API,
 * `<path>/<lang>`. The theme of the engine knows its path and builds the URLs.
 */
export interface IndexValues {
  type: "static" | "fetch";
}

/** Where the index routes of an engine are, and how they render. */
type IndexRouteOptions<C extends AppShape> = Pick<SearchOptions<C>, "render"> & {
  /**
   * The path of the routes without the base path: the index of a language is at `<path>/<lang>.json`, and its search API
   * at `<path>/<lang>`. A search apart from the site's, like one of the tools of agents, needs its own.
   * @defaultValue "/_vuesho/search"
   */
  path?: string;
};

/** The values of the index routes that `createIndexRoutes()` creates with the same options. */
export function getIndexValues<C extends AppShape>(
  ctx: Context<C>,
  { render = ctx.getContentRender() }: Pick<SearchOptions<C>, "render">,
): IndexValues {
  return { type: render === "static" ? "static" : "fetch" };
}

/**
 * Creates an engine's index routes in each language: the index as a data route, which the browser searches, or a search
 * API on request, `?query=` with `tag`, `limit` and `mode`. `server` creates a language's engine on its first request,
 * and again for new content or after a failure, from a function that reads the language's search indexes; an engine
 * that searches elsewhere never calls it. The browser searches with the routes' values, from `getIndexValues()`. Call it
 * in the `routes` hook.
 */
export function createIndexRoutes<C extends AppShape>(
  ctx: Context<C>,
  { createDataRoute, createApi }: RouteFns<C>,
  options: IndexRouteOptions<C> & IndexOptions<C>,
  server: (
    indexes: () => Promise<SearchIndex[]>,
    env: { lang: string; render: "static" | "dynamic" },
  ) => Awaitable<SearchServer>,
): void {
  const render = options.render ?? ctx.getContentRender();
  const servers = createCache<Promise<SearchServer>>();

  // Made once per content, and again after a failure, like one of a remote source that failed once.
  const getServer = (lang: C["lang"]) =>
    servers([ctx.getLoader(), lang], async () =>
      server(() => buildSearchIndexes(ctx, lang, options), { lang, render }),
    );

  const { path = toReservedPath("/search") } = options;

  for (const lang of ctx.languages) {
    if (render === "static") {
      createDataRoute({
        path: `${path}/${lang}.json`,
        async load() {
          const own = await getServer(lang);
          return own.export();
        },
      });
      continue;
    }

    createApi({
      path: `${path}/${lang}`,
      GET: async (request) => {
        const params = new URL(request.url).searchParams;
        const query = params.get("query") ?? "";
        if (!query.trim()) return Response.json([]);

        const limit = Number(params.get("limit"));
        const search: SearchQueryOptions = {
          tag: params.get("tag")?.split(",").filter(Boolean),
          ...(Number.isInteger(limit) && limit > 0 && { limit }),
          ...(params.get("mode") === "vector" && { mode: "vector" }),
        };

        const own = await getServer(lang);
        return Response.json(await own.search(query, search));
      },
    });
  }
}

/**
 * A search index as a document for Fumadocs' search services, which their `sync()` uploads, except for what each
 * service names its own way: the ID, and the other fields that `buildIndex` returns.
 */
export function toServiceDocument({
  id,
  title,
  description,
  breadcrumbs,
  url,
  structuredData,
  tag,
  ...extra
}: SearchIndex) {
  const document = {
    title,
    description,
    breadcrumbs,
    url,
    structured: {
      headings: structuredData.headings,
      // Fumadocs types `heading` as a key of every text, `undefined` before the first heading.
      contents: structuredData.contents.map((item) => ({ ...item, heading: item.heading })),
    },
    tag,
  };

  return { id, extra, document };
}

/**
 * The `build` hook of a search service that fills its index from the build. `upload` receives the write key and reads a
 * language's search indexes with `indexesOf`, one language at a time where the service syncs them separately. Without
 * `writeApiKey`, the build leaves the index as it is. When the option is set but empty, like from a variable the build
 * doesn't have, it warns and names the plugin's function, `plugin`, as other plugins name theirs.
 */
export function syncIndexes<C extends AppShape>(
  plugin: string,
  input: { writeApiKey?: string } & IndexOptions<C>,
  upload: (
    this: Context<C>,
    key: string,
    indexesOf: (lang: C["lang"]) => Promise<SearchIndex[]>,
  ) => Promise<void>,
): (this: Context<C>) => Promise<void> {
  return async function () {
    const { writeApiKey } = input;

    if (writeApiKey) {
      await upload.call(this, writeApiKey, (lang) => buildSearchIndexes(this, lang, input));
    } else if ("writeApiKey" in input) {
      warn(
        `\`writeApiKey\` of \`${plugin}()\` is empty, so the build left the index as it is: give it the key, like from an environment variable of the build, to upload the index.`,
      );
    }
  };
}
