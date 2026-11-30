// @vitest-environment jsdom
import { afterAll, afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  shallowRef,
  type Component,
  type VNodeChild,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { Link, useDataRoute, type Theme } from "vuesho/client";
import { applyPageHotUpdate } from "vuesho/internal";
import { createAppState, type AppState, type RouteRecord } from "../../src/app/app";
import { appStateKey, routerKey } from "../../src/app/composables";
import { createLoad } from "../../src/app/data-routes";
import {
  createRouter,
  type RouterOptions,
  type AfterEachHook,
  type BeforeEachHook,
} from "../../src/app/router";
import { loadPage } from "../../src/app/load-page";
import { forgetPagesOfModule } from "../../src/app/page-hot-update";
import type { PageContent } from "../../src/site/types";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { resolveColorMode, type ColorModeOptions } from "../../src/site/color-mode";
import { renderApp } from "../../src/server/render";
import { createSiteApp } from "../../src/app/site-app";
import testTheme from "../app/theme";
import { format, mount, stubBrowser } from "@vuesho/testing/dom";
import { toAppSite, createContentPage, createTestApp, createServerLoad } from "@vuesho/testing/app";

stubBrowser();

// jsdom doesn't track the scroll position of the window, so the test keeps it.
const scroll = { left: 0, top: 0 };
const scrollTo = vi.fn((options: ScrollToOptions) => {
  scroll.left = options.left ?? 0;
  scroll.top = options.top ?? 0;
});
vi.stubGlobal("scrollTo", scrollTo);
Object.defineProperty(window, "scrollX", { get: () => scroll.left, configurable: true });
Object.defineProperty(window, "scrollY", { get: () => scroll.top, configurable: true });

// The router loads a document with `location.assign()`. jsdom can't load another document, so the test only checks
// that the router asked for one.
const real = window.location;
const assign = vi.fn();
const reload = vi.fn();
vi.stubGlobal("location", {
  get href() {
    return real.href;
  },
  get pathname() {
    return real.pathname;
  },
  get search() {
    return real.search;
  },
  get hash() {
    return real.hash;
  },
  assign,
  reload,
});

// A router listens to `window` as long as the page lives, so the listeners of each test are removed after it.
const listening: [string, EventListenerOrEventListenerObject][] = [];
const addEventListener = window.addEventListener;
window.addEventListener = ((
  type: string,
  listener: EventListenerOrEventListenerObject,
  options?: AddEventListenerOptions | boolean,
) => {
  listening.push([type, listener]);
  addEventListener.call(window, type, listener, options);
}) as typeof window.addEventListener;
afterAll(() => {
  window.addEventListener = addEventListener;
});

// The tests share the window of jsdom. A navigation of an app changes the head, the attributes of `<html>` and
// `<body>` and the region that announces a page, and the color mode and the scroll positions are stored, so each test
// starts from the document and the storage as the file found them.
const head = document.head.innerHTML;
const body = document.body.innerHTML;
const attributes = (element: Element) =>
  [...element.attributes].map(({ name, value }) => [name, value]);
const roots = [document.documentElement, document.body].map((element) => ({
  element,
  initial: attributes(element),
}));

beforeEach(() => {
  // A new entry drops the entries after it, which a test that went back left, so a push adds an entry.
  window.history.pushState(null, "", "/");
  scroll.left = scroll.top = 0;
});
afterEach(() => {
  for (const [type, listener] of listening.splice(0)) window.removeEventListener(type, listener);
  document.head.innerHTML = head;
  document.body.innerHTML = body;
  for (const { element, initial } of roots) {
    for (const [name] of attributes(element)) element.removeAttribute(name!);
    for (const [name, value] of initial) element.setAttribute(name!, value!);
  }
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const Page: Component = { render: () => h("main", "page") };

async function router({
  beforeEach,
  afterEach,
  ...options
}: Partial<RouterOptions> & {
  url: string;
  beforeEach?: BeforeEachHook;
  afterEach?: AfterEachHook;
}) {
  // The state of the entry stays, since it holds where the reader was, like on a reload.
  window.history.replaceState(window.history.state, "", options.url);
  const created = createRouter({
    base: "/",
    toPath: (url) => url,
    toUrl: (path) => path,
    reload: async () => {},
    load: async () => ({ params: {}, show: () => {} }),
    ...options,
  });
  if (beforeEach) created.beforeEach(beforeEach);
  if (afterEach) created.afterEach(afterEach);
  await created.start();
  return created;
}

/** Returns whether the browser would follow the click: nothing prevented it before it reached `window`. */
function click(anchor: Element, init: MouseEventInit = {}): boolean {
  let followed = false;
  const listener = (event: Event) => {
    followed = !event.defaultPrevented;
    // jsdom can't load another document, so the click goes no further.
    event.preventDefault();
  };
  window.addEventListener("click", listener);
  anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  window.removeEventListener("click", listener);
  return followed;
}

/** Loads a page as the app of a site does, after the first one, which the server rendered. */
const loadOf =
  (state: AppState): RouterOptions["load"] =>
  async (path, first) => {
    if (first) return { params: {}, show: () => {} };
    const shown = await loadPage(state, path);
    return shown && { params: {}, show: () => void (state.shown.value = shown) };
  };

/**
 * Mounts links in an app at `/guide`, with the state of a site in English that knows no page, so a page it loads is
 * requested with `fetch`, which answers a content page unless the test answers it.
 */
async function mountLinks(links: () => VNodeChild, base = "/", routes: RouteRecord[] = []) {
  if (!vi.isMockFunction(globalThis.fetch)) answerPages();
  const load = createLoad(base, { [toSiteDataPath("en")]: siteData() });
  const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes }));
  const r = await router({ base, url: `${base}guide`, load: loadOf(state) });
  const app = createApp({ render: links });
  app.provide(appStateKey, state);
  app.provide(routerKey, r);
  const { container } = mount(app);
  return { router: r, container, state };
}

test("a link loads its page through the app and shows it, as the server answers the page", async () => {
  const requested = answerPages();
  const Layout = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: (props) => () => [
      h("h1", (props.page as { pageData: { title?: string } }).pageData.title),
      h(Link, { href: "/install" }, () => "Install"),
    ],
  });
  const guide: PageContent = {
    kind: "content",
    url: "/guide",
    params: {},
    data: {},
    pageData: { title: "Guide" },
    toc: [],
  };
  window.history.replaceState(window.history.state, "", "/guide");
  const { app, router } = await createTestApp(
    { theme: { extends: testTheme, layouts: { default: Layout } } },
    createContentPage(guide),
  );
  const { container } = mount(app);
  const anchor = container.querySelector("a")!;
  anchor.dispatchEvent(new MouseEvent("mouseenter"));
  expect(requested).toEqual([toPageDataPath("/install")]);
  expect(click(anchor)).toBe(false);
  await vi.waitFor(() => expect(container.querySelector("h1")?.textContent).toBe("Page"));
  expect(router.currentRoute.value.path).toBe("/install");
  // The prefetch loaded the page, so the navigation requests nothing more.
  expect(requested).toEqual([toPageDataPath("/install")]);
});

test("a click on a link of the site navigates in the app, with the base path", async () => {
  const { router, container } = await mountLinks(
    () => h(Link, { href: "/install" }, () => "Install"),
    "/docs/",
  );
  const anchor = container.querySelector("a")!;
  expect(anchor.getAttribute("href")).toBe("/docs/install");
  const entries = window.history.length;

  expect(click(anchor)).toBe(false);
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/install"));
  expect(window.location.pathname).toBe("/docs/install");
  expect(window.history.length).toBe(entries + 1);
  expect(assign).not.toHaveBeenCalled();
  await nextTick();
  expect(anchor.getAttribute("aria-current")).toBe("page");
});

test("a link scrolls when the path or the hash changes, always with `scroll`, and never with `scroll` false", async () => {
  const { router, container } = await mountLinks(() => [
    h(Link, { href: "/install", scroll: false }, () => "Install"),
    h(Link, { href: "/config" }, () => "Config"),
    h(Link, { href: "/config?tab=1" }, () => "Tab"),
    h(Link, { href: "/config?tab=2", scroll: true }, () => "Other tab"),
  ]);
  const [install, config, tab, other] = container.querySelectorAll("a");
  // A click starts a navigation, which is pending until the page shows and the router has scrolled.
  const follow = async (anchor: Element) => {
    click(anchor);
    expect(router.pending.value).toBe(true);
    await vi.waitFor(() => expect(router.pending.value).toBe(false));
  };
  scroll.top = 300;
  await follow(install!);
  expect(router.currentRoute.value.path).toBe("/install");
  expect(scroll.top).toBe(300);

  await follow(config!);
  expect(router.currentRoute.value.path).toBe("/config");
  expect(scroll.top).toBe(0);

  scroll.top = 300;
  await follow(tab!);
  expect(router.currentRoute.value.query).toEqual({ tab: "1" });
  expect(scroll.top).toBe(300);

  await follow(other!);
  expect(router.currentRoute.value.query).toEqual({ tab: "2" });
  expect(scroll.top).toBe(0);
});

/** Answers the request of the data of a page with a content page, and gives the URLs requested. */
function answerPages(): string[] {
  const requested: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    requested.push(String(url));
    return Response.json({
      kind: "content",
      url: "/",
      params: {},
      data: {},
      pageData: { title: "Page" },
      toc: [],
    } satisfies PageContent);
  });
  return requested;
}

test("a link loads its page when the reader points at it, unless `prefetch` is false", async () => {
  const requested = answerPages();
  const { container } = await mountLinks(() => [
    h(Link, { href: "/install" }, () => "Install"),
    h(Link, { href: "/config", prefetch: false }, () => "Config"),
    h(Link, { href: "/theme", prefetch: false }, () => "Theme"),
    h(Link, { href: "/deploy" }, () => "Deploy"),
  ]);
  const [install, config, theme, deploy] = container.querySelectorAll("a");

  for (const anchor of [config!, theme!]) {
    anchor.dispatchEvent(new MouseEvent("mouseenter"));
    anchor.dispatchEvent(new FocusEvent("focus"));
    anchor.dispatchEvent(new Event("touchstart"));
  }
  expect(requested).toEqual([]);

  install!.dispatchEvent(new MouseEvent("mouseenter"));
  expect(requested).toEqual([toPageDataPath("/install")]);
  deploy!.dispatchEvent(new FocusEvent("focus"));
  expect(requested).toEqual([toPageDataPath("/install"), toPageDataPath("/deploy")]);
});

test("a click the reader means for another tab or a download is left to the browser", async () => {
  const { router, container } = await mountLinks(() => [
    h(Link, { href: "/install" }, () => "plain"),
    h(Link, { href: "/install", target: "_blank" }, () => "new tab"),
    h(Link, { href: "/install", download: "" }, () => "download"),
    h(
      Link,
      { href: "/install", onClick: (event: Event) => event.preventDefault() },
      () => "handled",
    ),
    h(Link, { href: "https://example.com/install" }, () => "external"),
    h(Link, { href: "/install", external: true }, () => "marked external"),
  ]);
  const [plain, newTab, download, handled, external, markedExternal] =
    container.querySelectorAll("a");
  const entries = window.history.length;

  for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
    expect(click(plain!, { [modifier]: true }), modifier).toBe(true);
  }
  expect(click(plain!, { button: 1 }), "middle button").toBe(true);
  expect(click(newTab!)).toBe(true);
  expect(click(download!)).toBe(true);
  expect(click(external!)).toBe(true);
  expect(external!.target).toBe("_blank");
  expect(click(markedExternal!)).toBe(true);
  expect(click(handled!)).toBe(false);

  await nextTick();
  expect(router.currentRoute.value.path).toBe("/guide");
  expect(window.history.length).toBe(entries);
});

test("a link to a URL that runs a script has no href", async () => {
  const hostile = [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "\u0001javascript:alert(1)",
    "java\nscript:alert(1)",
    "java\tscript:alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html,<script>alert(1)</script>",
  ];
  const safe = ["https://example.com", "mailto:hi@example.com", "#usage", "deploy"];
  const { container } = await mountLinks(() => [
    ...hostile.map((href) => h(Link, { href }, () => "x")),
    h(Link, { href: "javascript:alert(1)", external: true }, () => "x"),
    ...safe.map((href) => h(Link, { href }, () => "x")),
  ]);
  const anchors = [...container.querySelectorAll("a")];

  for (const anchor of anchors.slice(0, hostile.length + 1)) {
    expect(anchor.hasAttribute("href"), anchor.outerHTML).toBe(false);
  }
  expect(anchors.slice(hostile.length + 1).map((anchor) => anchor.getAttribute("href"))).toEqual(
    safe,
  );
});

test("back restores the scroll position the reader left the page at", async () => {
  const r = await router({ url: "/a" });
  scroll.top = 500;
  await r.push("/b");
  expect(scroll.top).toBe(0);

  scroll.top = 120;
  window.history.back();
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/a"));
  await vi.waitFor(() => expect(scroll.top).toBe(500));
});

/** Scrolls the window, and waits until the router has written the position into the entry. */
async function scrollWindow(top: number) {
  scroll.top = top;
  window.dispatchEvent(new Event("scroll"));
  await new Promise((resolve) => setTimeout(resolve, 250));
}

test("forward restores the scroll position the reader left the page at", async () => {
  const r = await router({ url: "/a" });
  await r.push("/b");
  await scrollWindow(120);
  window.history.back();
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/a"));

  window.history.forward();
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/b"));
  await nextTick();
  expect(scroll.top).toBe(120);
});

test("by default, a navigation scrolls when the path or the hash changes, and not for a change of the query alone", async () => {
  const r = await router({ url: "/a" });
  scroll.top = 300;
  await r.push("/a?tab=1");
  expect(scroll.top).toBe(300);
  await r.push("/a?tab=1#usage");
  expect(scroll.top).toBe(0);
  scroll.top = 300;
  await r.replace("/b?tab=1");
  expect(scroll.top).toBe(0);

  // `true` scrolls for a change of the query alone, and `false` keeps the position for a change of the path.
  scroll.top = 250;
  await r.push("/b?tab=2", { scroll: true });
  expect(scroll.top).toBe(0);
  scroll.top = 300;
  await r.push("/c", { scroll: false });
  expect(scroll.top).toBe(300);

  // Back restores where the reader left a page, for a change of the query alone too.
  scroll.top = 700;
  window.history.back();
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/b"));
  await vi.waitFor(() => expect(scroll.top).toBe(300));
  window.history.back();
  await vi.waitFor(() => expect(r.currentRoute.value.query).toEqual({ tab: "1" }));
  await vi.waitFor(() => expect(scroll.top).toBe(250));
});

test("`scroll: false` keeps the scroll position, and `pending` is true while the page loads", async () => {
  let finish!: () => void;
  const slow = new Promise<void>((resolve) => (finish = resolve));
  const r = await router({
    url: "/a",
    beforeEach: (to) => (to.path === "/slow" ? slow : undefined),
  });
  scroll.top = 300;
  await r.replace("/b?tab=1", { scroll: false });
  expect(r.currentRoute.value.path).toBe("/b");
  expect(scroll.top).toBe(300);

  expect(r.pending.value).toBe(false);
  const going = r.push("/slow");
  expect(r.pending.value).toBe(true);
  finish();
  await going;
  expect(r.pending.value).toBe(false);
  expect(scroll.top).toBe(0);
});

test("with `trailingSlash`, the URL of a path ends with a slash unless the path has a file extension", async () => {
  const r = await router({ base: "/docs/", url: "/docs/a/", trailingSlash: true });
  expect(r.currentRoute.value).toMatchObject({ path: "/a", href: "/docs/a/" });
  expect(r.resolve("/b?tab=1#top")?.href).toBe("/docs/b/?tab=1#top");
  expect(r.resolve("/")?.href).toBe("/docs/");
  expect(r.resolve("/api/ping")?.href).toBe("/docs/api/ping/");
  expect(r.resolve("/llms.txt")?.href).toBe("/docs/llms.txt");
  // A relative path leads where the browser takes it, from the URL of the page, which ends with a slash.
  expect(r.resolve("./c")?.href).toBe("/docs/a/c/");
  expect(r.resolve("../c")?.href).toBe("/docs/c/");
  await r.push("/b/");
  expect(r.currentRoute.value.path).toBe("/b");
  expect(window.location.pathname).toBe("/docs/b/");
});

test("`prefetch()` loads the page a link leads to, and nothing for a link out of the site", async () => {
  const prefetched: string[] = [];
  const r = await router({
    base: "/docs/",
    url: "/docs/guide",
    load: async (path, first) => {
      if (!first) prefetched.push(path);
      return { params: {}, show: () => {} };
    },
  });
  r.prefetch("/install?tab=1#usage");
  r.prefetch("./config");
  r.prefetch("https://example.com/");
  expect(prefetched).toEqual(["/install", "/config"]);
});

test("a navigation slower than a later one never shows", async () => {
  let finish!: () => void;
  const slow = new Promise<void>((resolve) => (finish = resolve));
  const loaded: string[] = [];
  const shown: string[] = [];
  const r = await router({
    url: "/",
    async beforeEach(to, from) {
      if (!from) return;
      if (to.path === "/slow") await slow;
      loaded.push(to.path);
    },
    // What a `beforeEach` hook loaded is applied here, which only the navigation that shows its page runs.
    afterEach: (to) => void shown.push(to.path),
  });
  const entries = window.history.length;

  const toSlow = r.push("/slow");
  await r.push("/fast");
  finish();
  await toSlow;

  expect(r.currentRoute.value.path).toBe("/fast");
  expect(window.location.pathname).toBe("/fast");
  expect(loaded).toEqual(["/fast", "/slow"]);
  expect(shown).toEqual(["/fast"]);
  expect(window.history.length).toBe(entries + 1);
});

test("a hook sends a navigation to another path, and a removed hook no longer runs", async () => {
  const shown: string[] = [];
  const r = await router({ url: "/" });
  r.beforeEach((to) => (to.path === "/old" ? "/new?from=old" : undefined));
  const remove = r.afterEach((to) => void shown.push(to.path));
  const entries = window.history.length;

  await r.push("/old");
  expect(r.currentRoute.value).toMatchObject({ path: "/new", query: { from: "old" } });
  expect(window.location.pathname).toBe("/new");
  expect(window.history.length).toBe(entries + 1);

  remove();
  await r.push("/other");
  expect(shown).toEqual(["/new"]);
});

test("a navigation to another anchor of the page loads nothing", async () => {
  const beforeEach = vi.fn(() => undefined);
  const load = vi.fn(async () => ({ params: {}, show: () => {} }));
  const r = await router({ url: "/docs", load, beforeEach });
  const heading = document.createElement("h2");
  heading.id = "usage";
  heading.scrollIntoView = vi.fn();
  document.body.append(heading);
  onTestFinished(() => heading.remove());
  expect(beforeEach).toHaveBeenCalledTimes(1);

  await r.push("#usage");
  expect(r.currentRoute.value).toMatchObject({ path: "/docs", hash: "#usage" });
  expect(window.location.hash).toBe("#usage");
  expect(heading.scrollIntoView).toHaveBeenCalled();

  // The browser follows a link to an anchor by itself, and the route follows the address bar.
  real.hash = "#options";
  await vi.waitFor(() => expect(r.currentRoute.value.hash).toBe("#options"));

  expect(beforeEach).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledTimes(1);
});

test("a navigation that fails to load asks the server for the page", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const load = vi
    .fn<RouterOptions["load"]>()
    .mockResolvedValueOnce({ params: {}, show: () => {} })
    .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"))
    .mockResolvedValue({ params: {}, show: () => {} });
  const r = await router({ base: "/docs/", url: "/docs/", load });

  await r.push("/about?tab=team");
  expect(assign).toHaveBeenCalledWith("/docs/about?tab=team");
  expect(error).toHaveBeenCalled();
  expect(r.currentRoute.value.path).toBe("/");

  // The failed load isn't cached, so the next navigation loads the page again.
  await r.push("/about");
  expect(r.currentRoute.value.path).toBe("/about");
  expect(assign).toHaveBeenCalledTimes(1);
});

test("a guard that throws asks the server for the page too", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const r = await router({
    url: "/",
    beforeEach(_to, from) {
      if (from) throw new Error("the data of the page failed to load");
    },
  });

  await r.push("/guide");
  expect(assign).toHaveBeenCalledWith("/guide");
});

test("the data of the server is requested once, and again after a request that failed, which rejects", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("", { status: 500 }))
    .mockResolvedValueOnce(Response.json({ title: "My page" }))
    .mockResolvedValueOnce(new Response("", { status: 404 }))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce(Response.json({ title: "Offline" }));
  const load = createLoad("/docs/", { "/_vuesho/site/en.json": { name: "Vuesho" } });

  expect(await load("/_vuesho/site/en.json")).toEqual({ name: "Vuesho" });
  expect(fetch).not.toHaveBeenCalled();

  await expect(load("/_vuesho/pages/my page.json")).rejects.toThrow(
    'The data route "/_vuesho/pages/my page.json" failed: 500.',
  );
  expect(await load("/_vuesho/pages/my page.json")).toEqual({ title: "My page" });
  expect(await load("/_vuesho/pages/my page.json")).toEqual({ title: "My page" });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenLastCalledWith("/docs/_vuesho/pages/my%20page.json");

  expect(await load("/_vuesho/pages/missing.json")).toBeUndefined();
  expect(await load("/_vuesho/pages/missing.json")).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(3);

  await expect(load("/_vuesho/pages/offline.json")).rejects.toThrow("Failed to fetch");
  expect(await load("/_vuesho/pages/offline.json")).toEqual({ title: "Offline" });
});

// The tests below run the app of `src/app/site-app.ts` in the browser, with the custom pages of `test/app/routes.ts`.
// The page `/probe` prints what the composables give it.

const siteData = (colorMode?: ColorModeOptions): SiteData => ({
  site: { name: "Vuesho", description: "Docs of Vuesho" },
  dir: "ltr",
  layoutProps: {},
  rootProps: {},
  tree: { $fumadocs_loader: "page-tree", data: { $id: "root", name: "Docs", children: [] } },
  colorMode: resolveColorMode(colorMode),
  notFound: "/404",
});

const probe = (url: string, title: string, params: Record<string, string> = {}): PageContent => ({
  kind: "custom",
  url,
  route: url === "/probe" ? "/probe" : "/probe/[id]",
  params,
  props: {},
  pageData: { title },
  head: [{ tag: "title", content: title }],
});

/** The page data of `/stars`, a custom page whose component reads data routes. */
const stars: PageContent = {
  kind: "custom",
  url: "/stars",
  route: "/stars",
  params: {},
  props: {},
  pageData: { title: "Stars" },
  head: [{ tag: "title", content: "Stars" }],
};

function payload(url: string, colorMode?: ColorModeOptions): Record<string, unknown> {
  const path = url.replace(/[?#].*/, "");
  return {
    [toSiteDataPath("en")]: siteData(colorMode),
    [toPageDataPath(path)]: path === "/stars" ? stars : probe(path, "Probe"),
    ...(path === "/stars" && { "/api/stars.json": { stars: 42 } }),
  };
}

/** Shared data routes. The server reads them, but the document doesn't carry their values. */
const shared: Record<string, unknown> = { "/api/shared.json": { text: "shared" } };

async function hydrate(url: string, colorMode?: ColorModeOptions, build?: string) {
  window.history.replaceState(null, "", url);
  const data = payload(url, colorMode);
  const server = await createSiteApp(url, "/", "en", createLoad("/", { ...data, ...shared }));
  const html = await renderToString(server.app);

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  // The app of the server also runs in this window. The app of the browser starts from a fresh entry, so the scroll
  // position in its state is its own.
  window.history.replaceState(null, "", url);
  // Like `src/app/entry-client.ts`, this reads the shared routes that the server names before the app hydrates.
  const load = createLoad("/", data);
  if (url.startsWith("/stars")) await load("/api/shared.json");
  const browser = await createSiteApp(url, "/", "en", load, { build });
  const seen: string[] = [];
  browser.router.afterEach((to, from) => {
    seen.push(`${from?.path} > ${to.path}: ${container.querySelector("pre")?.textContent}`);
  });
  mount(browser.app, container);
  const shown = () => JSON.parse(container.querySelector("pre")!.textContent!);
  return { html, container, shown, seen, ...browser };
}

test("the composables give the same values on the server and on hydration, then what the browser knows", async () => {
  const warnings: string[] = [];
  vi.spyOn(console, "warn").mockImplementation((...args) => void warnings.push(format(args)));
  vi.spyOn(console, "error").mockImplementation((...args) => void warnings.push(format(args)));
  const { html, shown, seen, router } = await hydrate("/probe?tab=a#top");

  const server = JSON.parse(/<pre>(.*?)<\/pre>/.exec(html)![1]!.replace(/&quot;/g, '"'));
  expect(server).toEqual({
    path: "/probe",
    query: { tab: "a" },
    params: {},
    href: "/probe?tab=a#top",
    title: "Probe",
    name: "Vuesho",
    description: "Docs of Vuesho",
    lang: "en",
    dir: "ltr",
    tree: "root",
    // The server can't know the choice of the reader, so these are null.
    preference: null,
    isDark: null,
    url: "/a%20b?c#d",
  });

  // The system is light in jsdom, so `isDark` is false once mounted.
  await nextTick();
  expect(shown()).toEqual({ ...server, preference: "system", isDark: false });
  expect(warnings).toEqual([]);
  // `afterEach` runs for the first page once the app has hydrated, so `from` is undefined.
  expect(seen).toEqual([`undefined > /probe: ${JSON.stringify(server)}`]);

  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(probe("/probe/2", "Second", { id: "2" })),
  );
  await router.push("/probe/2");
  expect(shown()).toMatchObject({ path: "/probe/2", params: { id: "2" }, title: "Second" });
  expect(seen[1]).toBe(`/probe > /probe/2: ${JSON.stringify(shown())}`);
  expect(document.title).toBe("Second");
});

test("after a navigation, screen readers are told the title of the new page, once per page", async () => {
  const { router } = await hydrate("/probe");
  // The document of the first page announces itself.
  expect(document.getElementById("vuesho-announcer")).toBeNull();

  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(probe("/probe/2", "Second", { id: "2" })),
  );
  await router.push("/probe/2");
  const region = document.getElementById("vuesho-announcer")!;
  expect({
    live: region.getAttribute("aria-live"),
    atomic: region.getAttribute("aria-atomic"),
    text: region.textContent,
  }).toEqual({ live: "polite", atomic: "true", text: "Second" });

  // Another anchor of the same page isn't a new page.
  region.textContent = "";
  await router.push("/probe/2#usage");
  expect(router.currentRoute.value.hash).toBe("#usage");
  expect(region.textContent).toBe("");
});

test("a component reads a data route with `useDataRoute()`: the server renders with its value", async () => {
  // Like the `load` of the server, this reads a data route only when a component asks, with no value known before.
  const read: string[] = [];
  const load = createServerLoad(async (path) => {
    if (path === toSiteDataPath("en")) return siteData();
    read.push(path);
    if (path === "/api/broken.json") throw new Error("the API is down");
    return path === "/api/stars.json" ? { stars: 42 } : undefined;
  });
  const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
  const Probe = defineComponent({
    props: { path: { type: String, required: true } },
    setup(props) {
      const value = useDataRoute(() => props.path);
      return () => h("p", JSON.stringify(value.value ?? null));
    },
  });
  const render = (path: string) => {
    const app = createSSRApp({ render: () => h(Probe, { path }) });
    app.provide(appStateKey, state);
    return renderApp(app).then(({ html }) => html);
  };

  expect(await render("/api/stars.json")).toBe("<p>{&quot;stars&quot;:42}</p>");
  expect(await render("/api/none.json")).toBe("<p>null</p>");
  expect(read).toEqual(["/api/stars.json", "/api/none.json"]);
  await expect(render("/api/broken.json")).rejects.toThrow("the API is down");
});

test("the browser hydrates what `useDataRoute()` read on the server without a request, a shared route too", async () => {
  const warnings: string[] = [];
  vi.spyOn(console, "warn").mockImplementation((...args) => void warnings.push(format(args)));
  vi.spyOn(console, "error").mockImplementation((...args) => void warnings.push(format(args)));
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url) =>
      url === "/api/shared.json"
        ? Response.json({ text: "shared" })
        : new Response("", { status: 500 }),
    );
  const { html, container, seen } = await hydrate("/stars");

  const text = JSON.stringify({
    path: "/stars",
    title: "Stars",
    value: { stars: 42 },
    shared: { text: "shared" },
  });
  expect(html).toContain(`<pre>${text.replace(/"/g, "&quot;")}</pre>`);
  // The value of the page came with the document. The shared one was read before the app hydrated, as the entry of
  // the browser reads the shared routes that the server names.
  expect(seen).toEqual([`undefined > /stars: ${text}`]);
  await nextTick();
  expect(container.querySelector("pre")!.textContent).toBe(text);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/shared.json"]);
  expect(warnings).toEqual([]);
});

test("after a navigation, the ref of `useDataRoute()` is set once the data route is read", async () => {
  const { router, shown } = await hydrate("/probe");
  let answer!: (response: Response) => void;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === toPageDataPath("/stars")) return Response.json(stars);
    if (url === "/api/shared.json") return Response.json({ text: "shared" });
    return new Promise<Response>((resolve) => (answer = resolve));
  });

  await router.push("/stars");
  expect(shown()).toMatchObject({ path: "/stars", title: "Stars", value: null });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/stars.json"));
  answer(Response.json({ stars: 7 }));
  await vi.waitFor(() =>
    expect(shown()).toMatchObject({ value: { stars: 7 }, shared: { text: "shared" } }),
  );
});

test("`refresh()` loads the page on screen and the page tree again from the server", async () => {
  const { router, shown } = await hydrate("/probe");
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === toPageDataPath("/probe")) return Response.json(probe("/probe", "Probe, edited"));
    if (url === toSiteDataPath("en")) {
      const site = siteData();
      return Response.json({
        ...site,
        tree: { ...site.tree, data: { ...site.tree.data, $id: "edited" } },
      });
    }
    return new Response(null, { status: 404 });
  });
  expect(shown()).toMatchObject({ title: "Probe", tree: "root" });

  await router.refresh();
  await nextTick();
  expect(fetch).toHaveBeenCalledWith(toPageDataPath("/probe"));
  expect(fetch).toHaveBeenCalledWith(toSiteDataPath("en"));
  expect(shown()).toMatchObject({ path: "/probe", title: "Probe, edited", tree: "edited" });
});

test("`useDataRoute()` in the browser: a 404 has no value, and a failed request is reported and made again", async () => {
  const errors: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void errors.push(format(args)));
  const fetch = vi.spyOn(globalThis, "fetch");
  const path = shallowRef("/api/none.json");
  const Probe = defineComponent(() => {
    const value = useDataRoute(path);
    return () => h("p", JSON.stringify(value.value ?? null));
  });
  const container = document.createElement("div");
  const app = createApp(Probe);
  const load = createLoad("/", { [toSiteDataPath("en")]: siteData() });
  app.provide(
    appStateKey,
    await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] })),
  );

  fetch.mockResolvedValue(new Response("Not Found", { status: 404 }));
  mount(app, container);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  await nextTick();
  expect(container.textContent).toBe("null");
  expect(errors).toEqual([]);

  fetch.mockResolvedValue(new Response("", { status: 500 }));
  path.value = "/api/broken.json";
  await vi.waitFor(() => expect(errors).toHaveLength(1));
  expect(errors[0]).toContain(
    '[Vuesho] `useDataRoute("/api/broken.json")` failed to read the data route: The data route "/api/broken.json" failed: 500.',
  );
  expect(container.textContent).toBe("null");

  // A failed read isn't cached, so the next read requests it again.
  fetch.mockResolvedValue(Response.json({ stars: 3 }));
  path.value = "/api/none.json";
  await nextTick();
  path.value = "/api/broken.json";
  await vi.waitFor(() => expect(container.textContent).toBe('{"stars":3}'));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/none.json",
    "/api/broken.json",
    "/api/broken.json",
  ]);
});

test("the color mode is the reader's choice, which setting it applies and stores", async () => {
  localStorage.setItem("vuesho-color-mode", "dark");
  const { state, shown } = await hydrate("/probe");
  await nextTick();
  expect(shown()).toMatchObject({ preference: "dark", isDark: true });

  const { preference, isDark } = state.colorMode;
  preference.value = "light";
  await nextTick();
  expect(shown()).toMatchObject({ preference: "light", isDark: false });
  expect(document.documentElement.className).toBe("light");
  expect(localStorage.getItem("vuesho-color-mode")).toBe("light");
  expect(isDark.value).toBe(false);
});

test("a color mode that `ui.colorMode` fixes is known on the server, and stays while a choice is set", async () => {
  const { html, state } = await hydrate("/probe", { default: "dark", fixed: true });
  expect(html).toContain("&quot;preference&quot;:&quot;dark&quot;,&quot;isDark&quot;:true");
  state.colorMode.preference.value = "light";
  expect(state.colorMode.preference.value).toBe("dark");
});

test("a navigation whose page data can't be fetched loads the document instead of the not found page", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { router, shown } = await hydrate("/probe");
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
  await router.push("/probe/3");
  expect(assign).toHaveBeenCalledWith("/probe/3");
  expect(shown()).toMatchObject({ path: "/probe" });

  // A response that isn't the JSON of a page, like a page of the host after a deployment.
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<!DOCTYPE html>", { status: 200 }));
  await router.push("/probe/4");
  expect(assign).toHaveBeenLastCalledWith("/probe/4");
});

test("a navigation to a page of another build, like after a deployment, loads the document", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { router } = await hydrate(
    "/probe",
    undefined,
    new URL("/assets/entry-a.js", document.baseURI).href,
  );
  const answer = (path: string, build: string) =>
    vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ ...probe(path, "Probe"), build }));
  answer("/probe/2", "/assets/entry-a.js");
  await router.push("/probe/2");
  expect(router.currentRoute.value.path).toBe("/probe/2");
  expect(assign).not.toHaveBeenCalled();

  // The data names the entry of another build, whose modules would run with a second copy of Vue.
  answer("/probe/3", "/assets/entry-b.js");
  await router.push("/probe/3");
  expect(assign).toHaveBeenCalledWith("/probe/3");
  expect(router.currentRoute.value.path).toBe("/probe/2");
});

test("a link to a path the server answers without a page loads it as a document; a path with a dot can be a page", async () => {
  const { router, shown, container } = await hydrate("/probe");
  const notFound: PageContent = {
    kind: "not-found",
    url: "/404",
    pageData: { title: "Page Not Found" },
    head: [{ tag: "title", content: "Page Not Found" }],
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === toPageDataPath("/probe/v1.2")) {
      return Response.json(probe("/probe/v1.2", "Version", { id: "v1.2" }));
    }
    if (url === toPageDataPath("/404")) return Response.json(notFound);
    if (url === "/llms.txt") return new Response(null, { status: 200 });
    return new Response("Not Found", { status: 404 });
  });

  // Without a page, a `HEAD` request asks the server what is there, here a file.
  await router.push("/llms.txt");
  expect(assign).toHaveBeenCalledWith("/llms.txt");
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    [toPageDataPath("/llms.txt"), undefined],
    ["/llms.txt", "HEAD"],
  ]);
  expect(shown()).toMatchObject({ path: "/probe" });

  await router.push("/probe/v1.2");
  expect(shown()).toMatchObject({ path: "/probe/v1.2", params: { id: "v1.2" }, title: "Version" });

  // The not found page loads before it shows, so it is on screen in `afterEach`.
  let after: string | null | undefined;
  router.afterEach(() => (after = container.querySelector("main")?.textContent));
  await router.push("/missing");
  expect(after).toBe("not-found:Page Not Found");
  expect(container.querySelector("main")!.textContent).toBe("not-found:Page Not Found");
  expect(assign).toHaveBeenCalledTimes(1);
});

test("in a language other than the default, a file and a route load as documents, and a missing page is its not found page", async () => {
  const site: SiteData = {
    ...siteData(),
    notFound: "/cn/404",
    i18n: {
      locale: "cn",
      defaultLanguage: "en",
      hideLocale: "default-locale",
      languages: ["en", "cn"],
      locales: [
        { locale: "en", name: "English" },
        { locale: "cn", name: "中文" },
      ],
    },
  };
  const data = {
    [toSiteDataPath("cn")]: site,
    [toPageDataPath("/cn/probe")]: { ...probe("/cn/probe", "探针"), route: "/probe" },
  };
  window.history.replaceState(null, "", "/cn/probe");
  const html = await renderToString(
    (await createSiteApp("/cn/probe", "/", "cn", createLoad("/", data))).app,
  );
  const container = document.createElement("div");
  container.innerHTML = html;
  const { app, router } = await createSiteApp("/cn/probe", "/", "cn", createLoad("/", data));
  mount(app, container);

  const notFound: PageContent = {
    kind: "not-found",
    url: "/cn/404",
    pageData: { title: "页面未找到" },
    head: [{ tag: "title", content: "页面未找到" }],
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (url === toPageDataPath("/cn/404")) return Response.json(notFound);
    if (init?.method === "HEAD" && (url === "/cn/logo.svg" || url === "/cn/api/hello")) {
      return new Response(null, { status: 200 });
    }
    return new Response("Not Found", { status: 404 });
  });

  await router.push("/cn/logo.svg");
  expect(assign).toHaveBeenLastCalledWith("/cn/logo.svg");
  await router.push("/cn/api/hello");
  expect(assign).toHaveBeenLastCalledWith("/cn/api/hello");
  expect(assign).toHaveBeenCalledTimes(2);
  await router.push("/cn/missing");
  expect(assign).toHaveBeenCalledTimes(2);
  expect(container.querySelector("main")!.textContent).toBe("not-found:页面未找到");
  expect(router.currentRoute.value.path).toBe("/cn/missing");
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === "HEAD").map(([url]) => url),
  ).toEqual(["/cn/logo.svg", "/cn/api/hello", "/cn/missing"]);
  // `/guide/install` is a page of another language, so it loads another document.
  await router.push("/guide/install");
  expect(assign).toHaveBeenLastCalledWith("/guide/install");
});

test('with `hideLocale: "always"`, the app shows the path of its language at a URL without a prefix, and another language loads a document', async () => {
  const site: SiteData = {
    ...siteData(),
    notFound: "/cn/404",
    i18n: {
      locale: "cn",
      defaultLanguage: "en",
      hideLocale: "always",
      languages: ["en", "cn"],
      locales: [
        { locale: "en", name: "English" },
        { locale: "cn", name: "中文" },
      ],
    },
  };
  const data = {
    [toSiteDataPath("cn")]: site,
    [toPageDataPath("/cn/probe")]: { ...probe("/cn/probe", "探针"), route: "/probe" },
    [toPageDataPath("/cn/probe/v1")]: probe("/cn/probe/v1", "版本", { id: "v1" }),
  };
  window.history.replaceState(null, "", "/probe");
  const html = await renderToString(
    (await createSiteApp("/probe", "/", "cn", createLoad("/", data))).app,
  );
  const container = document.createElement("div");
  container.innerHTML = html;
  const { app, router } = await createSiteApp("/probe", "/", "cn", createLoad("/", data));
  mount(app, container);

  expect(router.currentRoute.value).toMatchObject({ path: "/cn/probe", href: "/probe" });
  // A path of the language of the document is at its URL without the prefix, and a URL without one is in that language.
  expect(router.resolve("/cn/probe/v1")).toMatchObject({ path: "/cn/probe/v1", href: "/probe/v1" });
  expect(router.resolve("/probe/v1")).toMatchObject({ path: "/cn/probe/v1", href: "/probe/v1" });
  // The URL of another language keeps its prefix, so the server sets the language when it redirects.
  expect(router.resolve("/en/probe")).toMatchObject({ path: "/en/probe", href: "/en/probe" });

  await router.push("/cn/probe/v1");
  expect(window.location.pathname).toBe("/probe/v1");
  expect(router.currentRoute.value.path).toBe("/cn/probe/v1");
  expect(assign).not.toHaveBeenCalled();
  await router.push("/en/probe");
  expect(assign).toHaveBeenLastCalledWith("/en/probe");
});

test("pointing at a link to a custom page loads its component as well as its data", async () => {
  const requested: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    requested.push(String(url));
    return Response.json({
      kind: "custom",
      url: "/about",
      route: "/about",
      params: {},
      props: {},
      pageData: { title: "About" },
    } satisfies PageContent);
  });
  const component = vi.fn(async () => ({ default: Page }));
  const { container } = await mountLinks(
    () => h(Link, { href: "/about" }, () => "About"),
    "/docs/",
    [{ path: "/about", component }],
  );
  container.querySelector("a")!.dispatchEvent(new MouseEvent("mouseenter"));
  expect(requested).toEqual([`/docs${toPageDataPath("/about")}`]);
  await vi.waitFor(() => expect(component).toHaveBeenCalledTimes(1));
});

test("a link relative to the page navigates in the app, and a hash is the browser's", async () => {
  const { router, container } = await mountLinks(() => [
    h(Link, { href: "deploy" }, () => "Deploy"),
    h(Link, { href: "?page=2" }, () => "Next"),
    h(Link, { href: "#usage" }, () => "Usage"),
    h(Link, { href: "https://example.com", class: "external" }, () => "Example"),
  ]);
  const [deploy, next, usage, example] = container.querySelectorAll("a");
  // The href stays as written, since the browser resolves it to the same URL as the router.
  expect(deploy!.getAttribute("href")).toBe("deploy");
  expect(usage!.getAttribute("href")).toBe("#usage");
  expect(example!.outerHTML).toBe(
    '<a href="https://example.com" rel="noreferrer noopener" target="_blank" class="external">Example</a>',
  );

  expect(click(usage!)).toBe(true);
  expect(click(next!)).toBe(false);
  await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ page: "2" }));
  expect(router.currentRoute.value.path).toBe("/guide");
  expect(click(deploy!)).toBe(false);
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/deploy"));
  expect(assign).not.toHaveBeenCalled();
});

test("after a reload, the app restores where the reader left an entry, which the state of the entry keeps", async () => {
  const r = await router({ url: "/0" });
  for (let i = 1; i <= 120; i++) {
    scroll.top = i * 10;
    await r.push(`/${i}`);
  }
  scroll.top = 1250;
  window.dispatchEvent(new Event("pagehide"));

  // The app of a reload at the entry restores where the reader left it, once it is mounted.
  const reload = async () => {
    scroll.top = 0;
    const reloaded = await router({ url: window.location.pathname });
    reloaded.mounted();
    return scroll.top;
  };
  expect(await reload()).toBe(1250);
  // Every entry keeps its own, with no limit on how many.
  window.history.go(-115);
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/5"));
  expect(await reload()).toBe(60);
});

test("a scroll that back follows at once doesn't reach the entry back goes to", async () => {
  const r = await router({ url: "/a" });
  scroll.top = 500;
  await r.push("/b");
  scroll.top = 120;
  window.dispatchEvent(new Event("scroll"));
  window.history.back();
  await vi.waitFor(() => expect(r.currentRoute.value.path).toBe("/a"));
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(scroll.top).toBe(500);
  expect(window.history.state.scroll).toEqual({ left: 0, top: 500 });
});

test("scrolling writes the position into the entry once it pauses, within Safari's limit on the history API", async () => {
  await router({ url: "/a" });
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const replaced = vi.spyOn(window.history, "replaceState");
  // Safari throws past 100 calls in 10 s. The reader scrolls for 50 ms and pauses for 250 ms, for 10 s.
  for (let time = 0; time < 10_000; time += 10) {
    if (time % 300 < 50) {
      scroll.top = time;
      window.dispatchEvent(new Event("scroll"));
    }
    vi.advanceTimersByTime(10);
  }
  vi.runAllTimers();
  expect(replaced.mock.calls.length).toBeLessThan(100);
  expect(window.history.state.scroll).toEqual({ left: 0, top: 9940 });
});

test("the app awaits the `enhanceApp` of each theme in order, so their router hooks see the first page", async () => {
  const seen: string[] = [];
  const extended: Theme = {
    async enhanceApp({ router }) {
      // A module the hook imports first.
      await new Promise((resolve) => setTimeout(resolve));
      router.beforeEach((to) => void seen.push(`extended ${to.path}`));
    },
  };
  const theme: Theme = {
    extends: [testTheme, extended],
    enhanceApp: ({ router }) => void router.beforeEach((to) => void seen.push(`own ${to.path}`)),
  };
  const guide: PageContent = {
    kind: "content",
    url: "/guide",
    params: {},
    data: {},
    pageData: { title: "Guide" },
    toc: [],
  };
  await createTestApp({ theme }, createContentPage(guide));
  expect(seen).toEqual(["extended /guide", "own /guide"]);
});

test("`refresh` loads the page on screen again through the hooks, where the reader is", async () => {
  const loads: string[] = [];
  const after: string[] = [];
  const r = await router({
    url: "/a#part",
    beforeEach: (to) => void loads.push(to.path),
    afterEach: (to, from) => void after.push(`${from?.path} > ${to.path}`),
  });
  scroll.top = 300;
  await r.refresh();
  expect(loads).toEqual(["/a", "/a"]);
  expect(after).toEqual(["/a > /a"]);
  expect(r.currentRoute.value).toMatchObject({ path: "/a", hash: "#part" });
  expect(scroll.top).toBe(300);
});

test("`refresh` during a navigation loads the page the reader is going to, and the navigation ends there", async () => {
  // The load of `/b` waits until the refresh has started.
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  const reloaded: string[] = [];
  const r = await router({
    url: "/a",
    reload: async (path) => void reloaded.push(path),
    load: async (path, first) => {
      if (!first && path === "/b" && reloaded.length === 0) await waiting;
      return { params: {}, show: () => {} };
    },
  });
  const going = r.push("/b");
  const refreshed = r.refresh();
  release();
  await Promise.all([going, refreshed]);
  expect(reloaded).toEqual(["/b"]);
  expect(r.currentRoute.value.path).toBe("/b");
  expect(window.location.pathname).toBe("/b");
});

test("a `refresh` after one during a navigation loads the page on screen again, without a new history entry", async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  const reloaded: string[] = [];
  const r = await router({
    url: "/a",
    reload: async (path) => void reloaded.push(path),
    load: async (path, first) => {
      if (!first && path === "/b" && reloaded.length === 0) await waiting;
      return { params: {}, show: () => {} };
    },
  });
  const going = r.push("/b");
  const refreshed = r.refresh();
  release();
  await Promise.all([going, refreshed]);
  const entries = window.history.length;
  await r.refresh();
  expect(reloaded).toEqual(["/b", "/b"]);
  expect(window.history.length).toBe(entries);
});

test("an updated module of a page's content renders from then on, and what the server sent for its page is forgotten", async () => {
  const First: Component = { render: () => h("p", "first") };
  const Second: Component = { render: () => h("p", "second") };
  const content: PageContent = {
    kind: "content",
    url: "/guide",
    params: {},
    data: {},
    pageData: { title: "Guide" },
    toc: [],
    body: { module: "/content/guide.md?v=1", file: "content/guide.md" },
  };
  const forget = vi.fn();
  const load = Object.assign(
    createServerLoad(async (path) => (path === toSiteDataPath("en") ? siteData() : content)),
    { forget },
  );
  const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));

  applyPageHotUpdate("content/guide.md", { default: First });
  const shown = await loadPage(state, "/guide");
  expect(shown?.page).toMatchObject({ kind: "content", Content: First });
  state.shown.value = shown;

  applyPageHotUpdate("content/guide.md", { default: Second });
  expect(forgetPagesOfModule(state, "content/guide.md")).toBe(true);
  expect(forget).toHaveBeenCalledWith(toPageDataPath("/guide"));
  expect((await loadPage(state, "/guide"))?.page).toMatchObject({ Content: Second });
  expect(forgetPagesOfModule(state, "content/other.md")).toBe(false);
});

test("an update of a file with several pages forgets what the server sent for each of them", async () => {
  const file = "content/[framework]/install.md";
  const contentOf = (url: string): PageContent => ({
    kind: "content",
    url,
    params: { framework: url.split("/")[1]! },
    data: {},
    pageData: { title: "Install" },
    toc: [],
    body: { module: `/${file}?v=1`, file },
  });
  const forget = vi.fn();
  const load = Object.assign(
    createServerLoad(async (path) =>
      path === toSiteDataPath("en")
        ? siteData()
        : contentOf(path === toPageDataPath("/vue/install") ? "/vue/install" : "/react/install"),
    ),
    { forget },
  );
  const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
  applyPageHotUpdate(file, { default: { render: () => h("p", "install") } });
  await loadPage(state, "/vue/install");
  state.shown.value = await loadPage(state, "/react/install");

  expect(forgetPagesOfModule(state, file)).toBe(true);
  expect(forget).toHaveBeenCalledWith(toPageDataPath("/vue/install"));
  expect(forget).toHaveBeenCalledWith(toPageDataPath("/react/install"));
});

test("a page shows once the data routes its page data names have loaded, so its content has their values as it mounts", async () => {
  const Cards = defineComponent({
    setup() {
      const cards = useDataRoute<string[]>("/api/cards.json");
      return () =>
        h(
          "ul",
          (cards.value ?? []).map((card) => h("li", card)),
        );
    },
  });
  const content: PageContent = {
    kind: "content",
    url: "/cards",
    params: {},
    data: {},
    pageData: { title: "Cards", dataRoutes: ["/api/cards.json"] },
    toc: [],
    body: { type: "cards", props: {} },
  };
  // Each request of the data route waits until the test answers it.
  const requested: string[] = [];
  let answer!: (response: Response | Error) => void;
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    requested.push(String(url));
    return new Promise<Response>((resolve, reject) => {
      answer = (response) => (response instanceof Error ? reject(response) : resolve(response));
    });
  });
  const load = createLoad("/", {
    [toSiteDataPath("en")]: siteData(),
    [toPageDataPath("/cards")]: content,
  });
  const theme = { ...testTheme, bodies: { cards: Cards } };
  const state = await createAppState("en", load, toAppSite({ theme, routes: [] }));

  const failing = loadPage(state, "/cards");
  await vi.waitFor(() => expect(requested).toEqual(["/api/cards.json"]));
  answer(new TypeError("Failed to fetch"));
  await expect(failing).rejects.toThrow("Failed to fetch");

  let shown: Awaited<ReturnType<typeof loadPage>>;
  const loading = loadPage(state, "/cards").then((page) => (shown = page));
  await vi.waitFor(() => expect(requested).toEqual(["/api/cards.json", "/api/cards.json"]));
  await new Promise((resolve) => setTimeout(resolve));
  expect(shown).toBeUndefined();
  answer(Response.json(["a", "b"]));
  await loading;

  const { Content } = shown!.page as { Content: Component };
  const app = createApp({ render: () => h(Content) });
  app.provide(appStateKey, state);
  const { container } = mount(app);
  expect(container.innerHTML).toBe("<ul><li>a</li><li>b</li></ul>");
  expect(requested).toHaveLength(2);
});

test("a content page of a dynamic file renders its content with its params as props, and the route has them", async () => {
  const Deploy = defineComponent({
    props: { framework: String, version: String },
    setup: (props) => () => h("p", `${props.framework} ${props.version ?? ""}`.trim()),
  });
  const content: PageContent = {
    kind: "content",
    url: "/astro/deploy",
    params: { framework: "astro" },
    data: {},
    pageData: { title: "Deploy" },
    toc: [],
    body: {
      module: "/content/[framework]/deploy.md",
      file: "content/[framework]/deploy.md",
      load: async () => ({ default: Deploy }),
    },
  };
  const load = createLoad("/", {
    [toSiteDataPath("en")]: siteData(),
    [toPageDataPath("/astro/deploy")]: content,
  });
  const { router } = await createSiteApp("/astro/deploy", "/", "en", load);
  expect(router.currentRoute.value.params).toEqual({ framework: "astro" });

  const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
  const shown = await loadPage(state, "/astro/deploy");
  const { Content } = shown!.page as { Content: Component };
  expect(await renderToString(createSSRApp({ render: () => h(Content) }))).toBe("<p>astro</p>");
  expect(await renderToString(createSSRApp({ render: () => h(Content, { version: "v2" }) }))).toBe(
    "<p>astro v2</p>",
  );
});
