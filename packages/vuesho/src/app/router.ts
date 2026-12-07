import { nextTick, shallowRef, type ShallowRef } from "vue";
import {
  decodePath,
  encodePath,
  sanitizeHref,
  splitPath,
  toSiteUrl,
  applyTrailingSlash,
} from "../routes/paths";
import type { Awaitable, RouteParams } from "../site/types";
import { VueshoError } from "../site/error";

/** Where the app is: the route of the page on screen, or of the page a navigation goes to. */
export interface Route {
  /** The page's path, without the base path. */
  path: string;
  /** The URL's query. A repeated key has its last value. */
  query: Record<string, string>;
  /** The hash with its `#`, or an empty string. */
  hash: string;
  /** The params of a custom page, a view, or a content page from a dynamic file. */
  params: RouteParams;
  /** The URL in the address bar, with the base path, the query and the hash. */
  href: string;
}

/** Where a link leads, before the page it shows is known. */
export type RouteLocation = Omit<Route, "params">;

export interface LoadedPath {
  params: RouteParams;
  prepare?: () => Promise<void>;
  show: () => void;
}

export interface RouterOptions {
  base: string;
  url: string;
  toPath: (url: string) => string;
  toUrl: (path: string) => string;
  trailingSlash?: boolean;
  load: (path: string, first: boolean) => Promise<LoadedPath | undefined>;
  reload: (path: string) => Promise<void>;
}

/**
 * Runs before a page shows, on the server and in the browser, in the order the hooks were added. `from` is the page on
 * screen, or `undefined` for the page the app starts at. Return `false` to cancel the navigation, or a path of the site
 * to go there instead.
 */
export type BeforeEachHook = (
  to: Route,
  from: Route | undefined,
) => Awaitable<void | false | string>;

/**
 * Runs in the browser once the app moved to a page, when the page is in the DOM and scrolled. `from` is the previous
 * page, or `undefined` for the page the app starts at, whose hooks run once the app is mounted.
 */
export type AfterEachHook = (to: Route, from: Route | undefined) => void;

/** The options of a navigation. */
export interface NavigationOptions {
  /**
   * `true` scrolls to the hash of the URL, or to the top, once the page shows, and `false` keeps the scroll position.
   * By default, the router scrolls when the path or the hash changes, and not for a change of the query alone.
   */
  scroll?: boolean;
}

export interface Router {
  /** The route of the page on screen. */
  readonly currentRoute: Readonly<ShallowRef<Route>>;
  /** Whether a navigation is loading its page. */
  readonly pending: Readonly<ShallowRef<boolean>>;
  /** Tells where a link leads, or gives `undefined` when it leaves the site. */
  resolve: (href: string) => RouteLocation | undefined;
  /** Goes to a site path, resolved from the page, in a new history entry. On failure, it loads the document. */
  push: (href: string, options?: NavigationOptions) => Promise<void>;
  /** Goes to a site path like `push`, replacing the current history entry. */
  replace: (href: string, options?: NavigationOptions) => Promise<void>;
  /** Goes to the previous entry, like the browser's back button. */
  back: () => void;
  /** Goes to the next entry, like the browser's forward button. */
  forward: () => void;
  /** Loads the page a link leads to, so navigating to it shows it at once, as `Link` does on hover. */
  prefetch: (href: string) => void;
  /**
   * Loads the page on screen again from the server, with the page tree, as after a content change, and keeps the scroll
   * position. The router hooks run as for a navigation to the same page.
   */
  refresh: () => Promise<void>;
  /** Adds a hook that runs before a page shows. Returns a function that removes it. */
  beforeEach: (hook: BeforeEachHook) => () => void;
  /** Adds a hook that runs once the app has moved to a page. Returns a function that removes it. */
  afterEach: (hook: AfterEachHook) => () => void;
}

export interface AppRouter extends Router {
  start: () => Promise<void>;
  mounted: () => void;
}

const PLACEHOLDER_ORIGIN = "http://site.invalid";

const MAX_REDIRECTS = 10;

// Safari throws past 100 calls of the history API in 10 seconds.
const SCROLL_DELAY = 200;

interface Scroll {
  left: number;
  top: number;
}

export function createRouter(options: RouterOptions): AppRouter {
  const { base, toPath, toUrl } = options;
  const inBrowser = typeof window !== "undefined";
  const beforeHooks = new Set<BeforeEachHook>();
  const afterHooks = new Set<AfterEachHook>();
  let current = 0;

  function resolve(href: string, from: string): RouteLocation | undefined {
    let url: URL;
    try {
      const base = href.startsWith("/")
        ? PLACEHOLDER_ORIGIN
        : PLACEHOLDER_ORIGIN + applyTrailingSlash(encodePath(from), options.trailingSlash);
      url = new URL(href, base);
    } catch {
      return;
    }

    if (url.origin !== PLACEHOLDER_ORIGIN) return;

    const decoded = decodePath(url.pathname);
    if (decoded === undefined) return;

    const path = toPath(decoded);

    return {
      path,
      query: Object.fromEntries(url.searchParams),
      hash: url.hash,
      href: toSiteUrl(base, toUrl(path), options.trailingSlash) + url.search + url.hash,
    };
  }

  function parseLocation(url: string): RouteLocation | undefined {
    const [pathname, rest] = splitPath(url);

    if (pathname + "/" === base) return resolve(`/${rest}`, "/");
    if (pathname.startsWith(base)) return resolve(pathname.slice(base.length - 1) + rest, "/");
  }

  async function load(
    target: RouteLocation,
    from: Route | undefined,
    redirects = 0,
  ): Promise<{ route: Route; prepare?: () => Promise<void>; commit: () => void } | undefined> {
    const page = await options.load(target.path, from === undefined);

    if (!page && inBrowser) {
      window.location.assign(target.href);
      return;
    }

    const route: Route = { ...target, params: page?.params ?? {} };

    for (const hook of beforeHooks) {
      const result = await hook(route, from);
      if (result === false) return;

      if (typeof result === "string") {
        const next = resolve(result, route.path);
        if (!next || redirects >= MAX_REDIRECTS) {
          throw new VueshoError(
            `A \`beforeEach\` hook sent "${route.path}" to "${result}", which is ${next ? "a loop of redirects" : "not a path of the site"}.`,
          );
        }

        return load(next, from, redirects + 1);
      }
    }

    return { route, prepare: page?.prepare, commit: page?.show ?? (() => {}) };
  }

  const initial = parseLocation(options.url);
  if (!initial) throw new VueshoError(`"${options.url}" is not a URL of the site.`);
  const route = shallowRef<Route>({ ...initial, params: {} });
  let started: Promise<void> | undefined;
  let first: Route | undefined;

  // When back or forward fires, `history.state` is already the next entry's, so the position of the entry being left
  // is written while the reader scrolls.
  let pendingScrollWrite: ReturnType<typeof setTimeout> | undefined;
  function saveScrollInEntry(scroll: Scroll = { left: window.scrollX, top: window.scrollY }) {
    clearTimeout(pendingScrollWrite);
    window.history.replaceState({ ...window.history.state, scroll }, "");
  }

  const isSameDocument = (a: Route, b: RouteLocation) =>
    a.path === b.path && JSON.stringify(a.query) === JSON.stringify(b.query);

  const pending = shallowRef(false);

  async function runNavigation(run: (id: number) => Promise<void>): Promise<void> {
    const id = ++current;
    pending.value = true;

    try {
      await run(id);
    } finally {
      if (id === current) pending.value = false;
    }
  }

  let pendingNavigation:
    | { id: number; target: RouteLocation; mode: "push" | "replace" | "pop"; scroll?: boolean }
    | undefined;

  const navigate = (
    target: RouteLocation,
    mode: "push" | "replace" | "pop",
    { scroll }: NavigationOptions = {},
  ) =>
    runNavigation(async (id) => {
      pendingNavigation = { id, target, mode, scroll };

      try {
        await show(id, target, mode, scroll);
      } finally {
        if (pendingNavigation?.id === id) pendingNavigation = undefined;
      }
    });

  async function show(
    id: number,
    target: RouteLocation,
    mode: "push" | "replace" | "pop",
    scroll: boolean | undefined,
    reload = false,
  ): Promise<void> {
    const from = route.value;
    const scrollBeforeLoad: Scroll = { left: window.scrollX, top: window.scrollY };
    const scrollOfEntry: Scroll | undefined =
      mode === "pop" ? window.history.state?.scroll : undefined;

    if (reload) await options.reload(target.path);

    const sameDocument = isSameDocument(from, target);
    const loaded =
      !reload && sameDocument
        ? { route: { ...from, ...target }, commit: () => {} }
        : await load(target, from);
    if (!loaded || id !== current) return;
    await loaded.prepare?.();
    if (id !== current) return;
    const { route: next, commit } = loaded;

    if (mode === "push") {
      saveScrollInEntry(scrollBeforeLoad);
      window.history.pushState(null, "", next.href);
    } else if (mode === "replace" || next.href !== target.href) {
      window.history.replaceState(window.history.state, "", next.href);
    }

    const restoreScrollTo =
      scrollOfEntry ?? (reload && sameDocument ? scrollBeforeLoad : undefined);

    commit();
    route.value = next;

    await nextTick();

    const pathOrHashChanged = next.path !== from.path || next.hash !== from.hash;
    const shouldScroll = restoreScrollTo !== undefined || (scroll ?? pathOrHashChanged);

    if (id === current && shouldScroll) {
      let element: HTMLElement | null = null;

      if (!restoreScrollTo && next.hash) {
        let hashId = next.hash.slice(1);

        try {
          hashId = decodeURIComponent(hashId);
        } catch {}

        element = document.getElementById(hashId);
      }

      if (restoreScrollTo) window.scrollTo(restoreScrollTo);
      else if (element) element.scrollIntoView();
      else window.scrollTo({ left: 0, top: 0 });
    }

    runAfterHooks(next, from);
  }

  function runAfterHooks(to: Route, from: Route | undefined) {
    for (const hook of afterHooks) {
      try {
        hook(to, from);
      } catch (error) {
        console.error(error);
      }
    }
  }

  async function go(
    href: string,
    mode: "push" | "replace",
    options?: NavigationOptions,
  ): Promise<void> {
    if (import.meta.env.SSR && !inBrowser) {
      throw new VueshoError(
        `\`router.${mode}("${href}")\` is called on the server, where the app renders one page: navigate in the browser, like in an event handler or \`onMounted\`, or send the page elsewhere with a \`beforeEach\` hook that returns a path.`,
      );
    }

    const target = resolve(href, route.value.path);
    if (!target) {
      const safe = sanitizeHref(href);
      if (safe !== undefined) window.location.assign(safe);
      return;
    }

    try {
      await navigate(target, mode, options);
    } catch (error) {
      console.error(error);
      window.location.assign(target.href);
    }
  }

  if (inBrowser) {
    window.history.scrollRestoration = "manual";
    window.addEventListener("pagehide", () => saveScrollInEntry());
    window.addEventListener(
      "scroll",
      () => {
        clearTimeout(pendingScrollWrite);
        pendingScrollWrite = setTimeout(saveScrollInEntry, SCROLL_DELAY);
      },
      { passive: true },
    );

    window.addEventListener("hashchange", () => {
      const { pathname, search, hash } = window.location;
      const target = parseLocation(pathname + search + hash);
      if (target && target.href !== route.value.href && isSameDocument(route.value, target)) {
        route.value = { ...route.value, ...target };
      }
    });

    window.addEventListener("popstate", () => {
      clearTimeout(pendingScrollWrite);

      const { pathname, search, hash } = window.location;
      const target = parseLocation(pathname + search + hash);
      if (!target) return window.location.reload();

      navigate(target, "pop").catch((error) => {
        console.error(error);
        window.location.reload();
      });
    });
  }

  function addHook<T>(hooks: Set<T>, hook: T): () => void {
    hooks.add(hook);
    return () => {
      hooks.delete(hook);
    };
  }

  return {
    currentRoute: route,
    resolve: (href) => resolve(href, route.value.path),
    pending,
    push: (href, navigation) => go(href, "push", navigation),
    replace: (href, navigation) => go(href, "replace", navigation),
    prefetch(href) {
      const target = resolve(href, route.value.path);
      if (target) options.load(target.path, false).catch(() => {});
    },
    beforeEach: (hook) => addHook(beforeHooks, hook),
    afterEach: (hook) => addHook(afterHooks, hook),
    start() {
      started ??= load(initial, undefined).then(async (loaded) => {
        if (!loaded) {
          throw new VueshoError(
            `A \`beforeEach\` hook cancelled the navigation to "${initial.path}", the page the app starts at: return a path to send it elsewhere, or cancel only when \`from\` is defined.`,
          );
        }

        await loaded.prepare?.();
        loaded.commit();
        first = loaded.route;
        route.value = loaded.route;

        if (inBrowser && loaded.route.href !== initial.href) {
          window.history.replaceState(window.history.state, "", loaded.route.href);
        }
      });

      return started;
    },
    refresh: () => {
      const interrupted = pendingNavigation;

      return runNavigation(async (id) => {
        if (!interrupted) return show(id, route.value, "replace", undefined, true);
        pendingNavigation = { ...interrupted, id };

        try {
          await show(id, interrupted.target, interrupted.mode, interrupted.scroll, true);
        } finally {
          if (pendingNavigation?.id === id) pendingNavigation = undefined;
        }
      });
    },
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    mounted() {
      const saved: Scroll | undefined = window.history.state?.scroll;
      if (saved) window.scrollTo(saved);

      if (first && route.value === first) runAfterHooks(first, undefined);
      first = undefined;
    },
  };
}
