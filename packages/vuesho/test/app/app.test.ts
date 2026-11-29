import { expect, test, vi } from "vitest";
import { usePage, useRouter, type Theme } from "../../src/app/index";
import type { RouteRecord } from "../../src/app/app";
import { createSite, type Site } from "../../src/site/site";
import type { AppShape, CustomPageOptions, Plugin } from "../../src/site/plugin";
import { routes } from "./routes";
import testTheme from "./theme";
import defaultTheme from "../../src/theme/default";
import { collectionOf } from "../collection";
import { serve } from "@vuesho/testing/serve";

const collection = collectionOf({
  "index.mdx": { title: "Home" },
  "guide/install.mdx": { title: "Install" },
});

const pageOptions: Record<string, CustomPageOptions> = {
  "/greet/[name]": {
    props: ({ params }) => (params.name === "nobody" ? undefined : { name: params.name, count: 2 }),
  },
};

/**
 * Serves a site as its server does, rendering each page with the app of `test/app`, its custom pages `pages` and its
 * theme `theme`. It answers with the status and the content of `<main>`.
 */
function serveApp(app: Site, pages: readonly RouteRecord[] = routes, theme: Theme = testTheme) {
  const get = serve(app, {
    pages: pages.map((route) => ({
      file: `src/pages${route.path}.vue`,
      path: route.path,
      options: () => pageOptions[route.path],
    })),
    app: { theme, routes: pages },
  });
  return async (path: string) => {
    const response = await get(path);
    const main = /<main>(.*?)<\/main>/.exec(await response.text())?.[1];
    return { status: response.status, main: main?.replace(/&quot;/g, '"') };
  };
}

// The catch-all custom page `[...rest]` also matches the path of this view, less specifically.
const blog: Plugin = {
  name: "blog",
  routes({ createView }) {
    createView({
      path: "/blog/[slug]",
      staticParams: [{ slug: "hello" }],
      data: { title: "A post" },
      view: () => ({ type: "post", props: {} }) as never,
    });
  },
};

test("the app renders the page the server answers for a URL, and `usePage()` is the page on every one", async () => {
  const get = serveApp(createSite(collection.toSource()).plugins(blog));

  expect(await get("/guide/install")).toEqual({ status: 200, main: "content:Install" });
  expect(await get("/blog/hello")).toEqual({ status: 200, main: "view:A post" });
  expect(await get("/about")).toEqual({ status: 200, main: "custom:undefined:{}" });
  expect(await get("/showcase/vue")).toEqual({
    status: 200,
    main: 'custom:undefined:{"slug":"vue"}',
  });
  expect(await get("/a/b")).toEqual({ status: 200, main: 'custom:undefined:{"rest":["a","b"]}' });
});

test("a URL without a page shows the not found page of the language, with its data", async () => {
  // Without the catch-all custom page, a path can have no page.
  const without = routes.filter((route) => route.path !== "/[...rest]");
  const get = serveApp(createSite(collection.toSource()), without);
  expect(await get("/nope/at/all")).toEqual({ status: 404, main: "not-found:Page Not Found" });
});

test("the app awaits `enhanceApp` before the first page, so a hook it adds redirects the page, with the base path", async () => {
  const theme: Theme = {
    extends: testTheme,
    async enhanceApp({ router }) {
      // A module the hook imports first.
      await new Promise((resolve) => setTimeout(resolve));
      router.beforeEach((to) => (to.path === "/guide/old" ? "/guide/install?from=old" : undefined));
    },
  };
  const get = serve(createSite(collection.toSource()), {
    base: "/docs/",
    app: { theme, routes },
  });
  const response = await get("/docs/guide/old");
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe("/docs/guide/install?from=old");
  // A page the hook doesn't send elsewhere renders.
  const page = await get("/docs/guide/install");
  expect(page.status).toBe(200);
  expect(/<main>(.*?)<\/main>/.exec(await page.text())?.[1]).toBe("content:Install");
});

test("a custom page receives the `props` of its `definePage()` as Vue props, from the server", async () => {
  const get = serveApp(createSite(collection.toSource()));
  expect(await get("/greet/vue")).toEqual({
    status: 200,
    main: 'greet:vue:2:{"name":"vue","count":2}',
  });
  // Its `props` returns `undefined` for "nobody", which makes the path a 404.
  expect(await get("/greet/nobody")).toEqual({ status: 404, main: "not-found:Page Not Found" });
});

test("a content page without a body renders with the layout of its source, from its data", async () => {
  const files = [{ type: "page" as const, path: "card.md", data: { title: "A card" } }];
  // The theme of `test/app` has `layouts.cards`, named after this source.
  const get = serveApp(createSite({ cards: { files } }));
  expect(await get("/card")).toEqual({ status: 200, main: "content:A card" });

  // `layouts.default` renders it too, with an empty `Content`.
  expect(await serveApp(createSite({ notes: { files } }))("/card")).toEqual({
    status: 200,
    main: "content:A card",
  });
});

test("a content page renders with the layout its `layout` names, else the one of its source", async () => {
  const cards = {
    files: [
      { type: "page" as const, path: "wide.md", data: { title: "Wide", layout: "wide" } },
      { type: "page" as const, path: "plain.md", data: { title: "Plain" } },
      { type: "page" as const, path: "set.md", data: { title: "Set" } },
    ],
  };
  const folder: Plugin = {
    name: "folder",
    transformPage: (_data, { path }) => (path === "/set" ? { layout: layoutOfSet } : undefined),
  };
  let layoutOfSet = "wide";
  const get = serveApp(createSite({ cards }).plugins(folder));
  expect(await get("/wide")).toEqual({ status: 200, main: "wide:Wide" });
  expect(await get("/plain")).toEqual({ status: 200, main: "content:Plain" });
  expect(await get("/set")).toEqual({ status: 200, main: "wide:Set" });

  layoutOfSet = "unknown";
  await expect(get("/set")).rejects.toThrow(
    'The page "/set" has `layout: "unknown"`, and the theme has no `layouts["unknown"]`: add it, or remove `layout` from its page data.',
  );
});

test("with the default theme, a page with `layout: home` renders in the home layout, and another in the docs layout", async () => {
  const files = [
    { type: "page" as const, path: "credits.md", data: { title: "Credits", layout: "home" } },
    { type: "page" as const, path: "guide.md", data: { title: "Guide" } },
  ];
  const get = serve(createSite({ files }), { app: { theme: defaultTheme } });
  const layoutsOf = async (path: string) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    return [...(await response.text()).matchAll(/id="(nd-[a-z]+-layout)"/g)].map(
      (match) => match[1],
    );
  };
  expect(await layoutsOf("/credits")).toEqual(["nd-home-layout"]);
  expect(await layoutsOf("/guide")).toEqual(["nd-docs-layout"]);
});

test("a body of the theme renders with the component of `bodies` its plugin names, from its props", async () => {
  const bodied = {
    files: [
      { type: "page" as const, path: "a.md", data: { title: "A" } },
      { type: "page" as const, path: "b.md", data: { title: "B" } },
    ],
  };
  const bodies: Plugin<AppShape, { bodies: { echo: { text: string; date: Date } } }> = {
    name: "bodies",
    getPageBody: (page) =>
      page.url === "/a"
        ? { type: "echo", props: { text: "from the server", date: new Date(0) } }
        : // A body the theme doesn't have.
          ({ type: "missing", props: {} } as never),
  };
  const get = serveApp(createSite({ bodied }).plugins(bodies));
  // The props reach the component as JSON, so the `Date` is a string.
  expect(await get("/a")).toEqual({
    status: 200,
    main: "<p>echo:from the server:1970-01-01T00:00:00.000Z</p>",
  });
  await expect(get("/b")).rejects.toThrow(
    'The page "/b" has the body "missing", which the theme has no component for in `bodies`: list the plugin whose theme gives it, or give a component in `bodies` of the theme of the site.',
  );
});

test("a composable called outside of the app names itself", () => {
  // Vue warns about the missing injection before the composable throws.
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(() => usePage()).toThrow("[Vuesho] `usePage()` is called outside of a Vuesho app");
  expect(() => useRouter()).toThrow("[Vuesho] `useRouter()` is called outside of a Vuesho app");
  warn.mockRestore();
});
