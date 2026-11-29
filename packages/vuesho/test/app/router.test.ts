import { expect, test } from "vitest";
import { matchRoute } from "../../src/routes/routes";
import { createRouter, type RouterOptions } from "../../src/app/router";

/** Stands in for the app, which loads the page the server answers for a path, with its params. */
const load: RouterOptions["load"] = async (path) => ({
  params: matchRoute("/blog/[slug]", path) ?? {},
  show: () => {},
});

/** The options of a site in one language, whose paths are those of its URLs. */
const site = {
  toPath: (url: string) => url,
  toUrl: (path: string) => path,
  reload: async () => {},
  load,
};

async function at(url: string, base = "/") {
  const router = createRouter({ base, url, ...site });
  await router.start();
  return router;
}

test("starts at the URL of the request, with its page loaded", async () => {
  const about = await at("/about?tab=team#people");
  expect(about.currentRoute.value).toMatchObject({
    path: "/about",
    query: { tab: "team" },
    hash: "#people",
    params: {},
    href: "/about?tab=team#people",
  });

  const post = await at("/blog/hello%20world/");
  expect(post.currentRoute.value).toMatchObject({
    path: "/blog/hello world",
    params: { slug: "hello world" },
    href: "/blog/hello%20world",
  });
});

test("reads the address bar with the base path, and links without it", async () => {
  const router = await at("/docs/guide/install", "/docs/");
  expect(router.currentRoute.value.path).toBe("/guide/install");
  expect((await at("/docs", "/docs/")).currentRoute.value.path).toBe("/");
  await expect(at("/elsewhere", "/docs/")).rejects.toThrow("is not a URL of the site");

  expect(router.resolve("/about")).toMatchObject({ path: "/about", href: "/docs/about" });
  expect(router.resolve("/")).toMatchObject({ path: "/", href: "/docs/" });
  expect(router.resolve("?page=2")).toMatchObject({ path: "/guide/install", query: { page: "2" } });
  expect(router.resolve("#usage")).toMatchObject({ path: "/guide/install", hash: "#usage" });
  expect(router.resolve("deploy")).toMatchObject({ path: "/guide/deploy" });
});

test("leaves other sites to the browser", async () => {
  const router = await at("/");
  expect(router.resolve("https://example.com/about")).toBeUndefined();
  expect(router.resolve("//example.com/about")).toBeUndefined();
  expect(router.resolve("mailto:hi@example.com")).toBeUndefined();
  // Unlike `//example.com`, repeated slashes inside a path don't name a host.
  expect(router.resolve("/about//")).toMatchObject({ path: "/about" });
});

test("runs the `beforeEach` hooks before the first page shows, in the order they were added", async () => {
  const seen: string[] = [];
  const router = createRouter({
    base: "/",
    url: "/blog/first",
    ...site,
  });
  router.beforeEach((to, from) => void seen.push(`${to.path} ${to.params.slug} ${from}`));
  const remove = router.beforeEach(() => void seen.push("removed"));
  router.beforeEach(() => void seen.push("last"));
  remove();
  await router.start();
  // `from` is undefined for the page the app starts at.
  expect(seen).toEqual(["/blog/first first undefined", "last"]);
});

test("a hook sends the first page to another path, or cancels it", async () => {
  const redirected = createRouter({
    base: "/docs/",
    url: "/docs/old",
    ...site,
  });
  redirected.beforeEach((to) => (to.path === "/old" ? "/about" : undefined));
  await redirected.start();
  expect(redirected.currentRoute.value).toMatchObject({
    path: "/about",
    href: "/docs/about",
  });

  // The first navigation has no page to stay on, so cancelling it fails.
  const cancelled = createRouter({ base: "/", url: "/about", ...site });
  cancelled.beforeEach(() => false);
  await expect(cancelled.start()).rejects.toThrow(
    'A `beforeEach` hook cancelled the navigation to "/about", the page the app starts at',
  );

  const loop = createRouter({ base: "/", url: "/a", ...site });
  loop.beforeEach((to) => (to.path === "/a" ? "/b" : "/a"));
  await expect(loop.start()).rejects.toThrow("a loop of redirects");
});

test("takes the params of a page from its load, and shows it once the hooks let it", async () => {
  const seen: string[] = [];
  const router = createRouter({
    base: "/",
    url: "/blog/hello",
    ...site,
    // The server renders `/blog/hello` with the content, so it gives no params, though `/blog/[slug]` matches.
    load: async (path) => ({ params: {}, show: () => void seen.push(`show ${path}`) }),
  });
  router.beforeEach(() => void seen.push("hook"));
  await router.start();
  expect(router.currentRoute.value.params).toEqual({});
  expect(seen).toEqual(["hook", "show /blog/hello"]);
  // Only the server knows the page of a link, so `resolve()` gives no params: the navigation brings them.
  expect(router.resolve("/blog/other")).toEqual({
    path: "/blog/other",
    query: {},
    hash: "",
    href: "/blog/other",
  });
});

test("a navigation on the server fails, naming what to do instead", async () => {
  const router = await at("/about");
  await expect(router.push("/blog/hello")).rejects.toThrow(
    '`router.push("/blog/hello")` is called on the server',
  );
  await expect(router.replace("/")).rejects.toThrow(
    '`router.replace("/")` is called on the server',
  );
});
