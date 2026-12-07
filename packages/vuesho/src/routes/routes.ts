import { addRoute, createRouter, findAllRoutes } from "rou3";
import type { Content } from "../site/content";
import { parseLocale } from "../i18n/locale";
import type { MarkdownContext } from "../markdown/outputs-server";
import type { Context } from "../site/context";
import { VueshoError } from "../site/error";
import type {
  AnyPlugin,
  ApiHandler,
  ApiRoute,
  CustomPageOptions,
  DataRoute,
  HttpMethod,
  PageRoute,
  PageRouteEnv,
  PageRouteOptions,
  RenderMode,
  RouteFns,
  ViewRoute,
} from "../site/plugin";
import type { Awaitable, PageData, RouteParams } from "../site/types";
import type { Translations } from "../ui/.translations";
import { escapeRegExp, escapeSitePath, normalizeUrlPath, unescapeSitePath } from "./paths";
import { createMemoryCache } from "../site/memory-cache";

const PARAM = /\[(\.\.\.)?([^[\]/]+)\]/g;

export const hasParams = (pattern: string) => /\[(\.\.\.)?[^[\]/]+\]/.test(pattern);

interface Compiled {
  regexp: RegExp;
  names: string[];
  rest?: string;
  rank: number[];
}

const SEGMENT_KIND = { static: 0, param: 1, restWithText: 2, restAlone: 3 } as const;

const compiled = new Map<string, Compiled>();

function compileRoutePattern(pattern: string): Compiled {
  const known = compiled.get(pattern);
  if (known) return known;

  const names: string[] = [];
  const rank: number[] = [];
  let rest: string | undefined;
  let source = "";

  for (const segment of pattern.split("/").filter(Boolean)) {
    const params = [...segment.matchAll(PARAM)];
    const [first] = params;

    if (first?.[1] && first[0] === segment) {
      rest = first[2]!;
      names.push(rest);
      source += "(?:/(.+))?";
      rank.push(SEGMENT_KIND.restAlone, 0);
      continue;
    }

    let last = 0;
    let literalLength = segment.length;

    source += "/";

    for (const match of params) {
      source += escapeRegExp(segment.slice(last, match.index));
      source += match[1] ? "([^/]+(?:/[^/]+)*?)" : "([^/]+?)";
      names.push(match[2]!);
      if (match[1]) rest = match[2];
      literalLength -= match[0].length;
      last = match.index + match[0].length;
    }

    source += escapeRegExp(segment.slice(last));

    let kind: number = SEGMENT_KIND.static;
    if (params.some((match) => match[1])) kind = SEGMENT_KIND.restWithText;
    else if (params.length > 0) kind = SEGMENT_KIND.param;

    rank.push(kind, -literalLength);
  }

  const out = { regexp: new RegExp(`^${source}$`), names, rest, rank };
  compiled.set(pattern, out);

  return out;
}

export function matchRoute(pattern: string, path: string): RouteParams | undefined {
  const { regexp, names, rest } = compileRoutePattern(pattern);
  const match = regexp.exec(path === "/" ? "" : path);
  if (!match) return;

  return Object.fromEntries(
    names.map((name, i) => {
      const value = match[i + 1];
      if (name === rest) return [name, value?.split("/").map(unescapeSitePath) ?? []];
      return [name, unescapeSitePath(value ?? "")];
    }),
  );
}

const RANK_OF_ENDED_PATTERN = -Infinity;

function compareByPattern(a: Entry, b: Entry): number {
  const x = compileRoutePattern(a.path).rank;
  const y = compileRoutePattern(b.path).rank;

  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) return (x[i] ?? RANK_OF_ENDED_PATTERN) - (y[i] ?? RANK_OF_ENDED_PATTERN);
  }

  return 0;
}

export function validateRoute(
  route: { path: string; staticParams?: unknown },
  owner = `The route "${route.path}"`,
): void {
  const fail = (reason: string): never => {
    throw new VueshoError(`${owner} is invalid: ${reason}.`);
  };

  if (!route.path.startsWith("/")) fail("a path starts with `/`");

  const parts = route.path.split("/").filter(Boolean);
  const names = new Set<string>();

  for (const [i, part] of parts.entries()) {
    if (/[[\]]/.test(part.replace(PARAM, ""))) {
      fail(`\`${part}\` has a bracket outside a param: a param is \`[name]\` or \`[...name]\``);
    }

    const params = [...part.matchAll(PARAM)];
    for (const [j, match] of params.entries()) {
      if (names.has(match[2]!)) fail(`the param \`${match[2]}\` is in it twice`);
      names.add(match[2]!);

      const next = params[j + 1];
      if (next?.index === match.index + match[0].length) {
        fail(`\`${part}\` has two params without text between them`);
      }

      if (match[1] && (i !== parts.length - 1 || next)) {
        fail("a rest param is the last param, in the last segment");
      }
    }
  }

  if (Array.isArray(route.staticParams)) {
    for (const entry of route.staticParams) resolveEntryPage(route.path, entry, owner);
  }
}

function resolveEntryPage(pattern: string, params: RouteParams, owner: string) {
  const { names } = compileRoutePattern(pattern);
  const fail = (reason: string): never => {
    throw new VueshoError(
      `${owner} has the entry ${JSON.stringify(params)} in \`staticParams\`, which ${reason}.`,
    );
  };

  for (const name of names) {
    if (params[name] === undefined) fail(`has no value for \`${name}\``);
  }

  for (const name of Object.keys(params)) {
    if (!names.includes(name)) fail(`has \`${name}\`, which is not a param of the route`);
  }

  const path = normalizeUrlPath(
    pattern.replace(PARAM, (_, _rest, name: string) => {
      const value = params[name]!;
      return Array.isArray(value) ? value.map(escapeSitePath).join("/") : escapeSitePath(value);
    }),
  );

  const read = matchRoute(pattern, path);
  if (!read || names.some((name) => JSON.stringify(read[name]) !== JSON.stringify(params[name]))) {
    fail(
      read
        ? `gives "${path}", where the route reads ${JSON.stringify(read)}`
        : `gives "${path}", which the route doesn't match`,
    );
  }

  return { path, params };
}

async function listStaticPages(
  route: { path: string; staticParams?: PageRouteOptions["staticParams"] },
  owner: string,
) {
  if (!hasParams(route.path)) return [{ path: route.path, params: {} }];

  const entries =
    typeof route.staticParams === "function"
      ? await route.staticParams()
      : (route.staticParams ?? []);

  return entries.map((entry) => resolveEntryPage(route.path, entry, owner));
}

/** A custom page, a `.vue` file of the pages folder. */
export interface CustomPageInput {
  /** The file from the project root, like `src/pages/blog/[slug].vue`. */
  file: string;
  /** The path as a route, like `/blog/[slug]`. */
  path: string;
  options: () => Awaitable<CustomPageOptions | undefined>;
}

export const FORM = "~form";

/** What makes the pages of a page route, which `pages/pages.ts` reads. */
export interface PageInfo {
  kind: "custom" | "view" | "not-found";
  data?: (env: PageRouteEnv) => Awaitable<Partial<PageData> | undefined>;
  markdown?: (env: PageRouteEnv) => Awaitable<string>;
  form?: (context: MarkdownContext) => Awaitable<string>;
  view?: ViewRoute["view"];
  props?: (env: PageRouteEnv) => Awaitable<object | undefined>;
  contentOf?: PageRouteOptions["contentOf"];
  record?: string;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
type ListedPage = Writable<PageRoute["pages"][number]>;

/**
 * A route of the site, as its plugin or its file created it: a server route with `server`, an API or a data route, or
 * a page route with `info`, a custom page, a view or a not found page, whose `route` plugins read.
 */
export interface Entry {
  /** Who made it, as errors name it, like `The API route "/a" of the plugin "b"`. */
  owner: string;
  /** The plugin that made it, which a custom page and a not found page have none of. */
  plugin?: string;
  /** The place of its plugin in the list of plugins, where a later plugin's route wins. */
  order?: number;
  path: string;
  /** None for a server route that renders as its page does. */
  render?: RenderMode;
  staticParams?: PageRouteOptions["staticParams"];
  server?: ApiRoute | DataRoute;
  lang?: string;
  data?: Partial<PageData>;
  info?: PageInfo;
  /** The page route as plugins read it, with the pages it lists, once the route is placed. */
  route?: Writable<PageRoute> & { pages: ListedPage[] };
}

export const toNotFoundPath = (ctx: Pick<Context, "localizePath">, lang: string) =>
  ctx.localizePath(lang, "/404");

export const respondNotFound = () => new Response("Not Found", { status: 404 });

function listMethods(route: ApiRoute | DataRoute): Set<string> {
  if ("load" in route) return new Set(["GET", "HEAD"]);
  if (route.ALL) return new Set(["*"]);

  const methods = new Set(Object.keys(route).filter((key) => /^[A-Z]+$/.test(key)));
  if (methods.has("GET")) methods.add("HEAD");

  return methods;
}

const canAnswer = (methods: Set<string>, method: string) => methods.has("*") || methods.has(method);

function answersAny(methods: Set<string>, other: Set<string>): boolean {
  for (const method of other) if (method === "*" || canAnswer(methods, method)) return true;
  return false;
}

function checkRender({ owner, path, render, staticParams }: Entry) {
  if (render !== "dynamic" && hasParams(path) && staticParams === undefined) {
    throw new VueshoError(
      render === "static"
        ? `${owner} is static, so the build generates the paths it lists, and it lists no \`staticParams\`: list them, or set \`render: "dynamic"\` to answer requests on a server.`
        : `${owner} follows its page, so the build generates the paths it lists whose page the build generates, and it lists no \`staticParams\`: list the paths of its pages, or set \`render: "dynamic"\` to answer requests on a server.`,
    );
  }
}

const lowercaseFirst = (owner: string) => owner.replace(/^[A-Z]/, (char) => char.toLowerCase());

const NOT_FOUND_TITLE = "Page Not Found(404 not found page)" satisfies keyof Translations;

const RANK = { custom: 1, view: 2, "not-found": 3 };
const getRank = (entry: Entry) => (entry.info ? RANK[entry.info.kind] : 0);

const splitData = (data: PageRouteOptions["data"]) =>
  typeof data === "function" ? { data: {}, fn: data } : { data: data ?? {}, fn: undefined };

/** The route rules of Nitro's `routeRules`, of which the server reads `prerender`. */
export type RouteRules = Readonly<Record<string, { readonly prerender?: boolean }>>;

export type Routes = ReturnType<typeof createRoutes>;

export function createRoutes(
  ctx: Context,
  {
    plugins,
    content,
    customPages = [],
    isStatic,
    routeRules = {},
  }: {
    plugins: readonly AnyPlugin[];
    content: Content;
    customPages?: readonly CustomPageInput[];
    isStatic: boolean;
    routeRules?: RouteRules;
  },
) {
  let entries: Entry[] = [];
  let routes: readonly PageRoute[] = [];
  let routeEntries = new Map<PageRoute, Entry>();
  let byPath = new Map<string, { entry: Entry; page: ListedPage }>();
  let dynamicPages: Entry[] = [];
  let servers: Entry[] = [];
  let creating = true;

  function addPages(
    lang: string | false | undefined,
    langs: readonly string[],
    entry: Omit<Entry, "owner">,
    ownerAt: (path: string) => string,
  ) {
    let languages: readonly (string | undefined)[] = langs;

    if (lang === false) languages = [undefined];
    else if (lang !== undefined) languages = [lang];

    for (const each of languages) {
      const path = each === undefined ? entry.path : ctx.localizePath(each, entry.path);

      const render =
        entry.render ?? (hasParams(path) && !entry.staticParams ? "dynamic" : "static");

      const own = {
        ...entry,
        owner: ownerAt(path),
        path,
        render,
        lang: each ?? ctx.getLanguage(path),
      };

      checkRender(own);
      entries.push(own);
    }
  }

  function addServer(
    server: ApiRoute | DataRoute,
    kind: "API" | "data",
    plugin: string,
    order: number,
  ) {
    const owner = `The ${kind} route "${server.path}" of the plugin "${plugin}"`;
    validateRoute(server, owner);

    const { path, staticParams } = server;

    let render = server.render;
    if (!render && !server.page) render = kind === "API" ? "dynamic" : "static";

    checkRender({ owner, path, render, staticParams });

    if (render === "dynamic" && staticParams !== undefined) {
      throw new VueshoError(
        `${owner} renders on demand and lists \`staticParams\`, which only a static route reads: remove \`staticParams\`, or set \`render: "static"\` and add a route with \`render: "dynamic"\` at the same path for the paths it doesn't list.`,
      );
    }

    entries.push({ owner, plugin, order, path, render, staticParams, server });
  }

  const createRouteFns = (plugin: string, order: number, langs: readonly string[]): RouteFns => ({
    createApi: (route) => addServer(route as ApiRoute, "API", plugin, order),
    createDataRoute: (route) => addServer(route as DataRoute, "data", plugin, order),
    createView(input) {
      const { lang, view, data, contentOf, markdown, ...route } = input as ViewRoute & {
        lang?: string | false;
      };

      validateRoute(route, `A view of the plugin "${plugin}" at "${route.path}"`);

      const own = splitData(data);
      const info: PageInfo = { kind: "view", data: own.fn, view, contentOf, markdown };

      addPages(
        lang,
        langs,
        { ...route, plugin, order, data: own.data, info },
        (path) => `A view of the plugin "${plugin}" at "${path}"`,
      );
    },
  });

  async function placeRoutes() {
    const failConflict = (first: Entry, second: Entry, path: string, server: boolean): never => {
      throw new VueshoError(
        server
          ? `${first.owner} and ${lowercaseFirst(second.owner)} are both at "${path}", and a path has one route: give one of them another path.`
          : `${first.owner} and ${lowercaseFirst(second.owner)} are both at "${path}", and a URL has one page: give one of them another path.`,
      );
    };

    const precedence = (entry: Entry) =>
      entry.info?.kind === "custom" ? Infinity : (entry.order ?? -1);
    const pick = (first: Entry, second: Entry, path: string, server: boolean) => {
      const a = precedence(first);
      const b = precedence(second);
      if (a === b) failConflict(first, second, path, server);
      return a > b ? first : second;
    };

    const atPattern = new Map<string, Entry[]>();
    const pages = new Map<string, { entry: Entry; page: ListedPage }>();
    const kept: Entry[] = [];
    const dropped = new Set<Entry>();

    for (const entry of entries.toSorted((a, b) => getRank(a) - getRank(b))) {
      const key = entry.path.replace(PARAM, (_, rest) => (rest ? "[...]" : "[]"));
      const same = (atPattern.get(key) ?? []).filter((each) => !dropped.has(each));
      const { info, server } = entry;

      if (server) {
        const methods = listMethods(server);

        const conflicting = same.filter((other) => {
          if (entry.render && other.render && other.render !== entry.render) return false;
          return answersAny(methods, listMethods(other.server!));
        });

        if (conflicting.some((other) => pick(other, entry, entry.path, true) === other)) continue;
        for (const other of conflicting) dropped.add(other);
      } else {
        const other = hasParams(entry.path) && same.find((each) => each.info);
        if (other) {
          if (pick(other, entry, entry.path, false) === other) continue;
          dropped.add(other);
        }

        const get = same.find((each) => each.server && canAnswer(listMethods(each.server), "GET"));
        if (get) {
          if (pick(get, entry, entry.path, true) === get) continue;
          dropped.add(get);
        }

        entry.route ??= {
          path: entry.path,
          lang: entry.lang!,
          render: entry.render!,
          data: Object.freeze({ ...entry.data }),
          markdown: info!.markdown !== undefined || info!.form !== undefined,
          pages: (await listStaticPages(entry, entry.owner)).map((page) => ({
            ...page,
            translations: [],
          })),
        };

        entry.route.pages = entry.route.pages.filter((page) => {
          const found = content.getLoader().getPageByUrl(page.path);
          if (found && !content.dynamicKeys.has(found.type)) {
            throw new VueshoError(
              `${entry.owner} renders "${page.path}", the URL of the content page "${found.path}", and a URL has one page: give one of them another path.`,
            );
          }

          const other = pages.get(page.path);
          if (other && !dropped.has(other.entry)) {
            if (pick(other.entry, entry, page.path, false) === other.entry) return false;

            const route = other.entry.route!;
            route.pages = route.pages.filter((each) => each !== other.page);
          }

          pages.set(page.path, { entry, page });
          return true;
        });
      }

      same.push(entry);
      atPattern.set(key, same);
      kept.push(entry);
    }

    for (const [path, { entry }] of pages) if (dropped.has(entry)) pages.delete(path);

    const siblings = new Map<string, { lang: string; path: string }[]>();

    for (const { entry, page } of pages.values()) {
      const key = ctx.i18n ? parseLocale(ctx.i18n, page.path).pathname : page.path;
      let own = siblings.get(key);
      if (!own) {
        own = [];
        siblings.set(key, own);
      }

      own.push({ lang: entry.lang!, path: page.path });
      page.translations = own;
    }

    for (const own of siblings.values()) {
      own.sort((a, b) => ctx.languages.indexOf(a.lang) - ctx.languages.indexOf(b.lang));
    }

    const placed: Entry[] = [];
    const placedRoutes: PageRoute[] = [];
    const entriesOfRoutes = new Map<PageRoute, Entry>();
    const dynamic: Entry[] = [];
    const serving: Entry[] = [];

    for (const entry of kept) {
      if (dropped.has(entry)) continue;
      placed.push(entry);
      if (entry.route) {
        placedRoutes.push(entry.route);
        entriesOfRoutes.set(entry.route, entry);
      }
      if (entry.info && entry.render === "dynamic") dynamic.push(entry);
      if (entry.server) serving.push(entry);
    }

    entries = placed;
    routes = placedRoutes;
    routeEntries = entriesOfRoutes;
    byPath = pages;

    dynamicPages = dynamic.sort(compareByPattern);
    servers = serving.sort(compareByPattern);
  }

  const prerenderRouter = createRouter<PrerenderRule>();
  let prerenders = false;
  const rulePaths: string[] = [];

  for (const [pattern, rule] of Object.entries(routeRules)) {
    if (typeof rule?.prerender !== "boolean") continue;

    prerenders = true;
    addRoute(prerenderRouter, undefined, pattern, { pattern, prerender: rule.prerender });
    if (rule.prerender && !pattern.includes("*")) rulePaths.push(normalizeUrlPath(pattern));
  }

  const prerenderRule = (path: string): PrerenderRule | undefined =>
    prerenders ? findAllRoutes(prerenderRouter, undefined, path).at(-1)?.data : undefined;
  const perReader = !isStatic && content.audienceKeys.length > 0;

  function resolve(url: string) {
    const listed = byPath.get(url);
    if (listed) return { entry: listed.entry, params: { ...listed.page.params } };

    const page = content.getLoader().getPageByUrl(url);
    if (page) return { page };

    for (const entry of dynamicPages) {
      const params = matchRoute(entry.path, url);
      if (params) return { entry, params };
    }
  }

  function resolveRender(url: string, found: NonNullable<ReturnType<typeof resolve>>): RenderMode {
    const rule = prerenderRule(url)?.prerender;
    if (rule !== undefined) return rule ? "static" : "dynamic";
    if (perReader) return "dynamic";

    if (found.page) {
      return isStatic || !content.dynamicKeys.has(found.page.type) ? "static" : "dynamic";
    }

    const listed = found.entry.render === "static" && byPath.get(url)?.entry === found.entry;
    return listed ? "static" : "dynamic";
  }

  function getPageRender(path: string): RenderMode | undefined {
    const url = normalizeUrlPath(path);
    const found = resolve(url);

    return found && resolveRender(url, found);
  }

  function getServerRender({ render, server }: Entry, params: RouteParams) {
    if (render) return render;

    const page = server!.page!(params);
    return page === undefined ? undefined : getPageRender(page);
  }

  const servedPaths = createMemoryCache<Promise<Set<string>>>();
  const readServedPaths = (entry: Entry): Promise<Set<string>> =>
    servedPaths([entry, content.getLoader()], async () => {
      const paths = new Set<string>();

      for (const page of await listStaticPages(entry, entry.owner)) {
        if (getServerRender(entry, page.params) === "static") paths.add(page.path);
      }

      return paths;
    });

  async function find(path: string, method: string) {
    let matched = false;

    for (const entry of servers) {
      const params = matchRoute(entry.path, path);
      const render = params && getServerRender(entry, params);
      if (!render || (render === "static" && !(await readServedPaths(entry)).has(path))) continue;
      matched = true;

      const route = entry.server!;
      const onDemand = render === "dynamic";
      let handler: ApiHandler | undefined;

      if (!("load" in route)) {
        const ofHead = method === "HEAD" ? route.GET : undefined;
        handler = route[method as HttpMethod] ?? ofHead ?? route.ALL;
      } else if (method === "GET" || method === "HEAD") {
        handler = async (request, context) => {
          const value = await loadDataRoute(route, context.params, onDemand ? request : undefined);
          return value === undefined ? respondNotFound() : Response.json(value);
        };
      }

      if (handler) return { route, params: params!, handler, matched, onDemand };
    }

    return { matched };
  }

  return {
    find,
    /**
     * The value of the data route at `path`, whether it is shared, and whether it read the request, which only a route
     * that renders on demand receives.
     */
    async readData(path: string, request?: Request) {
      const { route, params, onDemand } = await find(path, "GET");
      if (!route || !("load" in route)) {
        return { value: undefined, shared: false, requested: false };
      }

      let requested = false;
      const value = await loadDataRoute(route, params!, onDemand ? request : undefined, () => {
        requested = true;
      });

      return { value, shared: route.shared === true, requested };
    },
    isStatic,
    prerenderRule,
    /**
     * What the build requests: the pages that render `static`, of the static page routes, of the content and of the
     * `prerender: true` rules, and the paths that static server routes answer with `GET`. `rules` are the paths of
     * those rules that none of them is at.
     */
    async listGenerated(): Promise<{ paths: string[]; rules: string[] }> {
      const candidates = new Set(rulePaths);

      for (const page of content.getLoader().getPages()) candidates.add(page.url);

      for (const [path, listed] of byPath) {
        if (listed.entry.render === "static") candidates.add(path);
      }

      const paths = new Set<string>();

      for (const path of candidates) {
        if (getPageRender(path) === "static") paths.add(path);
      }

      for (const entry of entries) {
        const { render, server } = entry;
        if (!server || render === "dynamic") continue;

        const answersGet = "load" in server || server.GET || server.ALL;
        if (!answersGet) continue;

        for (const path of await readServedPaths(entry)) paths.add(path);
      }

      return { paths: [...paths], rules: rulePaths.filter((path) => !paths.has(path)) };
    },
    /** Every route of the site, its server routes first, then its page routes as `list()` gives them. */
    listAll: (): readonly Entry[] => entries,
    /** The entry of a page route, when it is one of the site's. */
    findRouteEntry: (route: PageRoute) => routeEntries.get(route),
    list(): readonly PageRoute[] {
      if (creating) {
        throw new VueshoError(
          "The page routes are read while plugins create them, in the `routes` hook: read the final list in `deriveRoutes`, or in a handler.",
        );
      }

      return routes;
    },
    /** The page at `path` that a page route lists, with its route. */
    findListed: (path: string) => byPath.get(path),
    resolve,
    getPageRender,
    getContentRender(source?: string | readonly (string | undefined)[]): RenderMode {
      const of = source === undefined ? content.keys : [source].flat();
      if (!isStatic && of.some((key) => content.dynamicKeys.has(key))) return "dynamic";

      const pages = content.getLoader().getPages();
      const onDemand = pages.some(
        (page) => of.includes(page.type) && resolveRender(page.url, { page }) === "dynamic",
      );

      return onDemand ? "dynamic" : "static";
    },
    async create() {
      for (const page of customPages) {
        const owner = `The custom page "${page.file}"`;
        const options = ((await page.options()) ?? {}) as CustomPageOptions & {
          [FORM]?: PageInfo["form"];
        };

        const { lang, data, props, contentOf, render, staticParams } = options;
        const form = options[FORM];
        validateRoute({ path: page.path, staticParams }, owner);

        if (lang !== undefined && lang !== false && !ctx.languages.includes(lang)) {
          throw new VueshoError(
            `${owner} has \`lang: ${JSON.stringify(lang)}\`, which is not a language of the site: write one of ${ctx.languages.map((each) => `"${each}"`).join(", ")}, or \`false\` for its path as written.`,
          );
        }

        const own = splitData(data);
        const info: PageInfo = {
          kind: "custom",
          data: own.fn,
          form,
          props:
            typeof props === "function" ? (props as PageInfo["props"]) : props && (() => props),
          contentOf,
          record: page.path,
        };

        const entry = { path: page.path, render, staticParams, data: own.data, info };
        addPages(lang, ctx.languages, entry, () => owner);
      }

      for (const [i, plugin] of plugins.entries()) {
        await plugin.routes?.call(ctx, createRouteFns(plugin.name, i, ctx.languages));
      }

      for (const lang of ctx.languages) {
        const path = toNotFoundPath(ctx, lang);
        if (entries.some((entry) => entry.info && entry.path === path)) continue;

        const title = ctx.translations[lang]?.[NOT_FOUND_TITLE] ?? "Page Not Found";
        const info: PageInfo = { kind: "not-found" };
        const owner = `The not found page of "${lang}"`;
        addPages(lang, ctx.languages, { path: "/404", data: { title }, info }, () => owner);
      }

      await placeRoutes();
      creating = false;

      const before = entries.length;

      const routesOf = new Map<string, PageRoute[]>();

      for (const route of routes) {
        let own = routesOf.get(route.lang);
        if (!own) {
          own = [];
          routesOf.set(route.lang, own);
        }
        own.push(route);
      }

      for (const [i, plugin] of plugins.entries()) {
        if (!plugin.deriveRoutes) continue;

        for (const lang of ctx.languages) {
          await plugin.deriveRoutes.call(ctx, createRouteFns(plugin.name, i, [lang]), {
            lang,
            routes: Object.freeze(routesOf.get(lang) ?? []),
          });
        }
      }

      if (entries.length > before) await placeRoutes();

      for (const route of routes) {
        for (const page of route.pages) Object.freeze(page.translations);
        Object.freeze(route.pages);
        Object.freeze(route);
      }

      Object.freeze(routes);
    },
  };
}

async function loadDataRoute(
  route: DataRoute,
  params: RouteParams,
  request: Request | undefined,
  onRequest?: () => void,
) {
  return route.load({
    params,
    get request() {
      if (request) onRequest?.();
      return request;
    },
  });
}

export interface PrerenderRule {
  pattern: string;
  prerender: boolean;
}
