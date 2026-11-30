// The app has its own router, as VitePress has (`src/client/app/router.ts` of VitePress), rather than Vue Router. Vue
// Router routes to a table of components the app holds, while the pages of a site are listed by its server, change
// while it runs with a dynamic source, and each loads its data and its module from the server, with the language of its
// URL and `trailingSlash` in its path. Vue Router would be one catch-all route around that loading, with history and
// guards of its own beside the ones this needs.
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

/**
 * A page the router loaded: its params, what a navigation waits for once its hooks let it go on, like the stylesheets
 * that a prefetch only preloads, and the function that puts it on screen once the navigation wins.
 */
export interface LoadedPath {
  params: RouteParams;
  prepare?: () => Promise<void>;
  show: () => void;
}

export interface RouterOptions {
  /** The base path of the site, with a trailing slash. */
  base: string;
  url: string;
  /**
   * The path that a URL path shows, when they differ, like when a URL has no language prefix and shows the path of
   * the document's language. A path of the site, like the `href` of a link, goes through it too.
   */
  toPath: (url: string) => string;
  /** The URL path that shows a path, the reverse of `toPath`. */
  toUrl: (path: string) => string;
  /** `trailingSlash` of the Vite plugin. */
  trailingSlash?: boolean;
  /**
   * Loads the page at a path before a navigation shows it, or gives `undefined` where the browser loads the document
   * instead. `first` is `true` for the page the app starts at. `prefetch()` calls it without showing the page.
   */
  load: (path: string, first: boolean) => Promise<LoadedPath | undefined>;
  /** Forgets what the app loaded for the page at a path, and loads the data of the site again, before `refresh()`. */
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
  /** The app calls it once, after the hooks are added. */
  start: () => Promise<void>;
  mounted: () => void;
}

/** A placeholder origin to resolve links against. A link that resolves to another origin leaves the site. */
const SITE = "http://site.invalid";

/** More redirects than this in one navigation are taken as a loop. */
const MAX_REDIRECTS = 10;

/**
 * How long scrolling pauses before the router writes the position into the entry, since Safari throws past 100 calls of
 * the history API in 10 seconds.
 */
const SCROLL_DELAY = 200;

interface Scroll {
  left: number;
  top: number;
}

/**
 * It loads a page before it shows it, so the server and the browser render it in one pass. A navigation that fails
 * falls back to loading the document from the server.
 */
export function createRouter(options: RouterOptions): AppRouter {
  const { base, toPath, toUrl } = options;
  const inBrowser = typeof window !== "undefined";
  const beforeHooks = new Set<BeforeEachHook>();
  const afterHooks = new Set<AfterEachHook>();
  let current = 0;

  function resolve(href: string, from: string): RouteLocation | undefined {
    let url: URL;
    try {
      // A relative `href` resolves as the browser resolves a link's `href`: against the page's URL, with its trailing
      // slash. A path that starts with `/` doesn't need that base.
      const base = href.startsWith("/")
        ? SITE
        : SITE + applyTrailingSlash(encodePath(from), options.trailingSlash);
      url = new URL(href, base);
    } catch {
      return;
    }

    if (url.origin !== SITE) return;

    // A path with a malformed escape can't name a page.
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

    // The server answers this path without a page, like a file or a route, so the browser requests it. On the server,
    // the document the app starts in is always a page, so this path is where a hook of the site sent the page: the
    // navigation goes on, and the response redirects there.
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

  // Where the reader was on a history entry is in its state, as Vue Router keeps it, so going back to it restores it,
  // also after a reload. When back or forward fires, `history.state` is already that of the next entry, so the entry
  // being left is written while the reader scrolls, and the write that waits is dropped before the entry changes.
  let scrolled: ReturnType<typeof setTimeout> | undefined;
  function keepScroll(scroll: Scroll = { left: window.scrollX, top: window.scrollY }) {
    clearTimeout(scrolled);
    window.history.replaceState({ ...window.history.state, scroll }, "");
  }

  const isSameDocument = (a: Route, b: RouteLocation) =>
    a.path === b.path && JSON.stringify(a.query) === JSON.stringify(b.query);

  const pending = shallowRef(false);

  /** Runs a navigation, which is pending until it ends, unless a later one has started. */
  async function track(run: (id: number) => Promise<void>): Promise<void> {
    const id = ++current;
    pending.value = true;

    try {
      await run(id);
    } finally {
      if (id === current) pending.value = false;
    }
  }

  /** The navigation that is pending, which a refresh shows in place of the page shown. */
  let going:
    | { id: number; target: RouteLocation; mode: "push" | "replace" | "pop"; scroll?: boolean }
    | undefined;

  const navigate = (
    target: RouteLocation,
    mode: "push" | "replace" | "pop",
    { scroll }: NavigationOptions = {},
  ) =>
    track(async (id) => {
      going = { id, target, mode, scroll };

      try {
        await show(id, target, mode, scroll);
      } finally {
        if (going?.id === id) going = undefined;
      }
    });

  /** Shows a page, or with `reload` loads it again, the page shown where the reader was. */
  async function show(
    id: number,
    target: RouteLocation,
    mode: "push" | "replace" | "pop",
    scroll: boolean | undefined,
    reload = false,
  ): Promise<void> {
    const from = route.value;
    // Read the scroll position now, since loading the next page can already change the height of the document.
    const leaving: Scroll = { left: window.scrollX, top: window.scrollY };
    const back: Scroll | undefined = mode === "pop" ? window.history.state?.scroll : undefined;

    if (reload) await options.reload(target.path);

    const sameDocument = isSameDocument(from, target);
    const loaded =
      !reload && sameDocument
        ? { route: { ...from, ...target }, commit: () => {} }
        : await load(target, from);
    // The navigation was cancelled, or the reader went elsewhere meanwhile, before or while its stylesheets load, so a
    // page the reader left never applies its styles.
    if (!loaded || id !== current) return;
    await loaded.prepare?.();
    if (id !== current) return;
    const { route: next, commit } = loaded;

    if (mode === "push") {
      keepScroll(leaving);
      window.history.pushState(null, "", next.href);
    } else if (mode === "replace" || next.href !== target.href) {
      // After a redirect of a hook on back or forward, the entry the browser is at gets the URL of the new page.
      window.history.replaceState(window.history.state, "", next.href);
    }

    const saved = back ?? (reload && sameDocument ? leaving : undefined);

    commit();
    route.value = next;

    await nextTick();

    // Going back or forward restores where the reader was. Otherwise, a change of the query alone, like a filter, keeps
    // the scroll position by default, as in Fumapress.
    const moved = next.path !== from.path || next.hash !== from.hash;
    const scrolls = saved !== undefined || (scroll ?? moved);

    if (id === current && scrolls) {
      let element: HTMLElement | null = null;

      if (!saved && next.hash) {
        let hashId = next.hash.slice(1);

        try {
          hashId = decodeURIComponent(hashId);
        } catch {
          // A malformed escape stays as written.
        }

        element = document.getElementById(hashId);
      }

      // A heading under a fixed header is offset by its CSS `scroll-margin`, which `scrollIntoView()` respects.
      if (saved) window.scrollTo(saved);
      else if (element) element.scrollIntoView();
      else window.scrollTo({ left: 0, top: 0 });
    }

    // The page is in the DOM even when a later navigation has started, so its hooks run.
    runAfterHooks(next, from);
  }

  // An error of a hook is only reported, since the page already shows.
  function runAfterHooks(to: Route, from: Route | undefined) {
    for (const hook of afterHooks) {
      try {
        hook(to, from);
      } catch (error) {
        console.error(error);
      }
    }
  }

  // When the app can't load the page, like after a deployment, the browser loads the document from the server.
  async function go(
    href: string,
    mode: "push" | "replace",
    options?: NavigationOptions,
  ): Promise<void> {
    // Vite replaces `import.meta.env.SSR`, so the browser's build leaves this out.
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
    // The app restores the scroll position itself, once the page it goes back to has rendered.
    window.history.scrollRestoration = "manual";
    window.addEventListener("pagehide", () => keepScroll());
    window.addEventListener(
      "scroll",
      () => {
        clearTimeout(scrolled);
        scrolled = setTimeout(keepScroll, SCROLL_DELAY);
      },
      { passive: true },
    );

    // The browser handles a click on an anchor of the page, and the route follows the address bar.
    window.addEventListener("hashchange", () => {
      const { pathname, search, hash } = window.location;
      const target = parseLocation(pathname + search + hash);
      if (target && target.href !== route.value.href && isSameDocument(route.value, target)) {
        route.value = { ...route.value, ...target };
      }
    });

    window.addEventListener("popstate", () => {
      clearTimeout(scrolled);

      const { pathname, search, hash } = window.location;
      const target = parseLocation(pathname + search + hash);
      if (!target) return window.location.reload();

      navigate(target, "pop").catch((error) => {
        console.error(error);
        window.location.reload();
      });
    });
  }

  /** Adds a router hook, and returns the function that removes it. */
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
      // A failed request is retried by the navigation, which reports the error.
      if (target) options.load(target.path, false).catch(() => {});
    },
    beforeEach: (hook) => addHook(beforeHooks, hook),
    afterEach: (hook) => addHook(afterHooks, hook),
    start() {
      started ??= load(initial, undefined).then(async (loaded) => {
        // The server renders a page and the browser hydrates it, so there is no previous page to stay on.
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
    // A refresh during a navigation, like an update of a module, loads the page the reader is going to.
    refresh: () => {
      const own = going;

      return track(async (id) => {
        if (!own) return show(id, route.value, "replace", undefined, true);
        going = { ...own, id };

        try {
          await show(id, own.target, own.mode, own.scroll, true);
        } finally {
          if (going?.id === id) going = undefined;
        }
      });
    },
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    mounted() {
      const saved: Scroll | undefined = window.history.state?.scroll;
      if (saved) window.scrollTo(saved);

      // A navigation that started before the app was mounted runs the hooks of its own page instead.
      if (first && route.value === first) runAfterHooks(first, undefined);
      first = undefined;
    },
  };
}
