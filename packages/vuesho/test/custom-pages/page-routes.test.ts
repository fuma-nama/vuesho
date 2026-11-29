import { expect, test } from "vitest";
import { getSiteContext } from "../../src/site/context";
import type { AppShape, CustomPageOptions, PageRoute, Plugin } from "../../src/site/plugin";
import { createSite, type Site } from "../../src/site/site";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import type { PageContent } from "../../src/site/types";
import { defineI18n } from "../../src/i18n/index";
import type { CustomPageInput } from "../../src/routes/routes";
import { collectionOf } from "../collection";
import { createClientBuild, serve } from "@vuesho/testing/serve";

const collection = collectionOf({
  "index.mdx": { title: "Home" },
  "index.cn.mdx": { title: "首页" },
  "guide/install.mdx": { title: "Install" },
});
const i18n = defineI18n({
  languages: ["en", "cn"],
  defaultLanguage: "en",
  hideLocale: "default-locale",
});

// A page as the build gives it, whose options are typed by its route as `vuesho/type-check` types its `definePage()`.
const page = <P extends string>(
  path: P,
  options?: CustomPageOptions<string, P>,
): CustomPageInput => ({
  file: `src/pages${path === "/" ? "/index" : path}.vue`,
  path,
  options: () => options as CustomPageOptions | undefined,
});

const handlerOf = (app: Site, pages: CustomPageInput[] = []) =>
  serve(app, {
    pages,
    html: (content) => `<main>${content?.kind}:${content?.pageData.title}</main>`,
  });

const pathsOf = async (app: Site, pages: CustomPageInput[] = []) =>
  (await handlerOf(app, pages).build()).paths;

const mainOf = async (response: Response) => /<main>(.*?)<\/main>/.exec(await response.text())?.[1];

test("a custom page is a page route in every language, with its params, data and `lang`", async () => {
  const app = createSite(collection.toSource(), { i18n }).config({
    site: { name: "Docs", baseUrl: "https://example.com" },
  });
  const pages = [
    page("/showcase/[slug]", {
      staticParams: [{ slug: "vuesho" }, { slug: "fumapress" }],
      data: ({ params, lang }) =>
        params.slug === "missing" ? undefined : { title: `Showcase: ${params.slug} (${lang})` },
    }),
    page("/landing", { lang: "en", data: { title: "Landing" } }),
    page("/legal", { lang: false, data: { title: "Legal" } }),
    // Without `staticParams`, a page with params renders on demand, so the build lists none of its pages.
    page("/users/[id]", { data: ({ params }) => ({ title: `User ${params.id}` }) }),
  ];
  const get = handlerOf(app, pages);

  expect(await mainOf(await get("/showcase/vuesho"))).toBe("custom:Showcase: vuesho (en)");
  expect(await mainOf(await get("/cn/showcase/vuesho"))).toBe("custom:Showcase: vuesho (cn)");
  const html = await (await get("/cn/showcase/fumapress")).text();
  expect(html).toContain("<title>Showcase: fumapress (cn) | Docs</title>");
  expect(html).toContain(
    '<link rel="alternate" hreflang="en" href="https://example.com/showcase/fumapress">',
  );
  expect((await get("/showcase/other")).status).toBe(404);

  expect(await mainOf(await get("/landing"))).toBe("custom:Landing");
  expect((await get("/cn/landing")).status).toBe(404);
  expect(await mainOf(await get("/legal"))).toBe("custom:Legal");
  expect((await get("/cn/legal")).status).toBe(404);
  expect(await mainOf(await get("/cn/users/42"))).toBe("custom:User 42");

  const content: PageContent = await (await get(toPageDataPath("/cn/showcase/vuesho"))).json();
  expect(content).toEqual({
    url: "/cn/showcase/vuesho",
    build: "/assets/entry.js",
    kind: "custom",
    route: "/showcase/[slug]",
    params: { slug: "vuesho" },
    props: {},
    pageData: { title: "Showcase: vuesho (cn)" },
    head: expect.arrayContaining([
      { tag: "title", content: "Showcase: vuesho (cn) | Docs" },
      { tag: "meta", attrs: { property: "og:title", content: "Showcase: vuesho (cn)" } },
    ]),
  });

  const paths = await pathsOf(app, pages);
  expect(paths).toEqual(
    expect.arrayContaining([
      "/showcase/vuesho",
      "/cn/showcase/fumapress",
      "/_vuesho/pages/cn/showcase/vuesho.json",
      "/landing",
      "/legal",
      "/404.html",
      "/cn/404.html",
      "/_vuesho/pages/cn/404.json",
    ]),
  );
  expect(paths).not.toContain("/users/[id]");
  expect(paths).not.toContain("/404");
});

test("the props of a custom page come from the server as JSON, and `undefined` is no page there", async () => {
  const app = createSite(collection.toSource(), { i18n });
  const pages = [
    page("/team", { props: { members: ["a", "b"] } }),
    page("/posts/[slug]", {
      staticParams: [{ slug: "hello" }, { slug: "dated" }],
      data: ({ params }) => ({ title: params.slug }),
      props: async ({ params, lang }) => {
        if (params.slug === "dated") return { date: new Date("2026-01-02T00:00:00Z") };
        return { slug: params.slug, lang };
      },
    }),
    page("/users/[id]", {
      render: "dynamic",
      props: ({ params, request }) =>
        params.id === "0" ? undefined : { id: Number(params.id), request: !!request },
    }),
  ];
  const get = handlerOf(app, pages);
  const propsOf = async (path: string) =>
    ((await (await get(toPageDataPath(path))).json()) as { props: unknown }).props;

  expect(await propsOf("/team")).toEqual({ members: ["a", "b"] });
  expect(await propsOf("/cn/posts/hello")).toEqual({ slug: "hello", lang: "cn" });
  // The props travel as JSON, so a `Date` becomes the same string on the server and in the browser.
  expect(await propsOf("/posts/dated")).toEqual({ date: "2026-01-02T00:00:00.000Z" });
  expect(await propsOf("/users/42")).toEqual({ id: 42, request: true });
  expect((await get("/users/0")).status).toBe(404);
  expect((await get(toPageDataPath("/users/0"))).status).toBe(404);

  // A page the build generates can't be a 404. Each case below uses a fresh site, since a started site keeps its pages.
  const fresh = () => createSite(collection.toSource());
  const missing = handlerOf(fresh(), [
    page("/posts/[slug]", { staticParams: [{ slug: "a" }], props: () => undefined }),
  ]);
  await expect(missing("/posts/a")).rejects.toThrow(
    'The custom page "src/pages/posts/[slug].vue" returns nothing for "/posts/a", which its `staticParams` list',
  );

  const text = handlerOf(fresh(), [page("/text", { props: () => "a" as never })]);
  await expect(text("/text")).rejects.toThrow(
    'The custom page "src/pages/text.vue" returns "a" from `props` for "/text"',
  );
});

test("the page at `/404` of a language is its not found page", async () => {
  const app = createSite(collection.toSource(), { i18n }).config({
    site: { name: "Docs" },
  });
  const get = handlerOf(app);
  const missing = await get("/cn/nope");
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain('<html lang="cn"');
  expect((await (await get(toPageDataPath("/cn/404"))).json()).kind).toBe("not-found");
  expect((await get("/cn/404")).status).toBe(404);

  const own = handlerOf(createSite(collection.toSource(), { i18n }), [
    page("/404", { data: { title: "Lost" } }),
  ]);
  const response = await own("/nope");
  expect(response.status).toBe(404);
  expect(await mainOf(response)).toBe("custom:Lost");
  expect((await (await own(toPageDataPath("/cn/404"))).json()).pageData).toEqual({
    title: "Lost",
    noindex: true,
  });
});

test("a URL has one page: a conflict that no order settles fails when the site starts, naming both", async () => {
  const app = createSite(collection.toSource());
  await expect(handlerOf(app, [page("/guide/install")])("/")).rejects.toThrow(
    'The custom page "src/pages/guide/install.vue" renders "/guide/install", the URL of the content page "guide/install.mdx", and a URL has one page: give one of them another path.',
  );

  // Two routes of one plugin at one path fail.
  const twoViews = createSite(collection.toSource()).plugins({
    name: "a",
    routes({ createView }) {
      createView({ path: "/x", view: () => undefined });
      createView({ path: "/x", view: () => undefined });
    },
  });
  await expect(handlerOf(twoViews)("/")).rejects.toThrow(
    'A view of the plugin "a" at "/x" and a view of the plugin "a" at "/x" are both at "/x", and a URL has one page: give one of them another path.',
  );

  await expect(handlerOf(app, [page("/about", { lang: "fr" })])("/")).rejects.toThrow(
    'The custom page "src/pages/about.vue" has `lang: "fr"`, which is not a language of the site',
  );
  await expect(
    // @ts-expect-error: a type error too, which a site without types doesn't see
    handlerOf(app, [page("/[a]/[b]", { staticParams: [{ a: "x" }] })])("/"),
  ).rejects.toThrow(
    'The custom page "src/pages/[a]/[b].vue" has the entry {"a":"x"} in `staticParams`, which has no value for `b`',
  );
});

test("where two plugins have routes at one path, the later plugin's route wins, for every kind of route", async () => {
  const data = (name: string, path: string, render?: "dynamic"): Plugin => ({
    name,
    routes: ({ createDataRoute }) => createDataRoute({ path, load: () => name, render }),
  });
  const api = (name: string, path: string): Plugin => ({
    name,
    routes: ({ createApi }) =>
      createApi({ path, ALL: () => new Response(name), render: "dynamic" }),
  });
  const view = (name: string): Plugin => ({
    name,
    routes: ({ createView }) =>
      createView({
        path: "/x",
        data: { title: name },
        view: () => ({ type: name, props: {} }) as never,
      }),
  });
  const handler = (...plugins: Plugin[]) =>
    handlerOf(createSite(collection.toSource()).plugins(...plugins));

  expect(await (await handler(data("a", "/i.json"), data("b", "/i.json"))("/i.json")).json()).toBe(
    "b",
  );
  // An API and a data route conflict when their patterns match, whatever their params are named.
  const routes = handler(api("a", "/s/[lang]"), data("b", "/s/[id]", "dynamic"));
  expect(await (await routes("/s/x")).json()).toBe("b");
  expect(await (await handler(view("a"), api("b", "/x"))("/x")).text()).toBe("b");
  expect(await mainOf(await handler(api("a", "/x"), view("b"))("/x"))).toBe("view:b");
  expect(await mainOf(await handler(view("a"), view("b"))("/x"))).toBe("view:b");

  const shared = createSite(collection.toSource()).plugins({
    name: "a",
    routes({ createApi, createDataRoute }) {
      createDataRoute({
        path: "/d/[...path]",
        staticParams: [{ path: ["one"] }],
        load: () => "static",
      });
      createDataRoute({ path: "/d/[...path]", render: "dynamic", load: () => "dynamic" });
      createApi({ path: "/api", GET: () => new Response("get") });
      createApi({ path: "/api", POST: () => new Response("post") });
    },
  });
  const get = handlerOf(shared);
  expect(await (await get("/d/one")).json()).toBe("static");
  expect(await (await get("/d/two")).json()).toBe("dynamic");
  expect(await (await get("/api", { method: "POST" })).text()).toBe("post");
});

test("a custom page replaces the page of a plugin at its path or pattern", async () => {
  const blog: Plugin<AppShape, { views: { post: { slug?: string }; tag: object } }> = {
    name: "blog",
    routes({ createView }) {
      createView({
        path: "/blog/[slug]",
        staticParams: [{ slug: "a" }, { slug: "b" }],
        view: ({ params }) => ({ type: "post", props: { slug: params.slug } }),
      });
      createView({ path: "/tags/[tag]", view: () => ({ type: "tag", props: {} }) });
    },
  };
  const app = createSite(collection.toSource()).plugins(blog);
  const get = handlerOf(app, [
    page("/blog/a", { data: { title: "Mine" } }),
    page("/tags/[name]", { data: { title: "Tags" } }),
  ]);
  expect(await mainOf(await get("/blog/a"))).toBe("custom:Mine");
  expect((await (await get(toPageDataPath("/blog/b"))).json()).kind).toBe("view");
  expect(await mainOf(await get("/tags/vue"))).toBe("custom:Tags");
  const routes = getSiteContext().getPageRoutes();
  expect(routes.find((route) => route.path === "/blog/[slug]")?.pages.map((p) => p.path)).toEqual([
    "/blog/b",
  ]);
  expect(routes.some((route) => route.path === "/tags/[tag]")).toBe(false);
});

test("a view with `lang: false` is at its path as written, outside the languages", async () => {
  const legal: Plugin<AppShape, { views: { legal: object } }> = {
    name: "legal",
    routes({ createView }) {
      createView({
        path: "/legal",
        lang: false,
        data: { title: "Legal" },
        view: () => ({ type: "legal", props: {} }),
      });
      createView({
        path: "/terms",
        data: { title: "Terms" },
        view: () => ({ type: "legal", props: {} }),
      });
    },
  };
  const get = handlerOf(createSite(collection.toSource(), { i18n }).plugins(legal));
  expect(await mainOf(await get("/legal"))).toBe("view:Legal");
  expect((await get("/cn/legal")).status).toBe(404);
  expect(await mainOf(await get("/cn/terms"))).toBe("view:Terms");
  const routes = getSiteContext().getPageRoutes();
  expect(routes.filter((route) => route.path.endsWith("/legal"))).toMatchObject([
    {
      path: "/legal",
      lang: "en",
      pages: [{ path: "/legal", translations: [{ lang: "en", path: "/legal" }] }],
    },
  ]);
});

test("a view and a custom page show the content of content pages as their own pages have it, and their Markdown leaves it out", async () => {
  let read = 0;
  const notes: Plugin<AppShape, { views: { notes: object } }> = {
    name: "notes",
    getPageBody(page) {
      if (page.url === "/") {
        return {
          file: "content/index.mdx",
          load: async () => ({ default: {}, links: ["content/guide/install.mdx#setup"] }),
        };
      }
      if (page.url === "/guide/install") return { html: "<p>Install</p>" };
    },
    routes({ createView }) {
      createView({
        lang: "en",
        path: "/notes",
        data: { title: "Notes" },
        view: () => ({ type: "notes", props: {} }),
        markdown: () => "The notes.",
        contentOf: ({ lang }) => {
          read++;
          return Object.fromEntries(this.getPages(lang).map((page) => [page.url, page]));
        },
      });
    },
  };
  const pages = [
    page("/home", {
      lang: "en",
      contentOf: () => ({ home: getSiteContext().getPage("/")! }),
    }),
  ];
  const get = serve(createSite(collection.toSource(), { i18n }).plugins(notes), {
    pages,
    assets: createClientBuild(),
    html: () => "",
  });
  const home = {
    url: "/",
    params: {},
    body: { module: "/assets/content/index.mdx.js", file: "content/index.mdx" },
    links: { "content/guide/install.mdx#setup": "/guide/install#setup" },
  };
  const view: PageContent = await (await get(toPageDataPath("/notes"))).json();
  expect(view).toMatchObject({
    kind: "view",
    contentOf: {
      "/": home,
      "/guide/install": { url: "/guide/install", params: {}, body: { html: "<p>Install</p>" } },
    },
  });
  const custom: PageContent = await (await get(toPageDataPath("/home"))).json();
  expect(custom).toMatchObject({ kind: "custom", contentOf: { home } });
  // The page preloads the modules of the content it shows, as a content page preloads its own.
  expect(await (await get("/home")).text()).toContain(
    '<link rel="modulepreload" href="/assets/content/index.mdx.js">',
  );

  read = 0;
  expect(await getSiteContext().getPageMarkdown("/notes")).toBe("# Notes\n\nThe notes.");
  expect(read).toBe(0);
});

test("`transformPageMarkdown` changes the Markdown of content pages and page routes, each plugin on the result of the one before", async () => {
  const text: Plugin<AppShape, { views: { notes: object } }> = {
    name: "text",
    getPageText: (page) => (page.url === "/guide/install" ? "Run it." : undefined),
    routes({ createView }) {
      createView({
        lang: "en",
        path: "/notes",
        data: { title: "Notes" },
        view: () => ({ type: "notes", props: {} }),
        markdown: () => "The notes.",
      });
    },
  };
  const seen: unknown[] = [];
  const heading: Plugin = {
    name: "heading",
    transformPageMarkdown(_markdown, { pageData, path, text, page, route }) {
      seen.push({ path, page: page?.url, route: route?.path, text });
      return `# ${pageData.title} (${path})\n\n${text ?? ""}`;
    },
  };
  const footer: Plugin = {
    name: "footer",
    transformPageMarkdown: (markdown, { path }) =>
      path === "/notes" ? undefined : `${markdown}\n\nMIT License`,
  };
  const get = serve(createSite(collection.toSource(), { i18n }).plugins(text, heading, footer));
  await get("/guide/install");
  const ctx = getSiteContext();
  expect(await ctx.getPageMarkdown("/guide/install")).toBe(
    "# Install (/guide/install)\n\nRun it.\n\nMIT License",
  );
  expect(await ctx.getPageMarkdown("/notes")).toBe("# Notes (/notes)\n\nThe notes.");
  expect(seen).toEqual([
    { path: "/guide/install", page: "/guide/install", route: undefined, text: "Run it." },
    { path: "/notes", page: undefined, route: "/notes", text: "The notes." },
  ]);
});

test("`deriveRoutes` makes routes from the final list, which `routes` can't read", async () => {
  let readInRoutes: unknown;
  const seen: Record<string, string[]> = {};
  const print: Plugin = {
    name: "print",
    routes() {
      try {
        this.getPageRoutes();
      } catch (error) {
        readInRoutes = (error as Error).message;
      }
    },
    deriveRoutes({ createApi, createView }, { lang, routes }) {
      seen[lang] = routes.map((route) => route.path);
      const paths = routes.flatMap((route) => route.pages.map((each) => each.path));
      createApi({
        path: `${this.localizePath(lang, "/print")}/[...path].txt`,
        render: "static",
        staticParams: paths.map((path) => ({ path: path.slice(1).split("/") })),
        GET: (_request, { params }) => new Response(`print of /${params.path.join("/")}`),
      });
      // Each call makes a view in its own language. It renders on demand, so it lists no page.
      createView({
        path: "/print-index",
        render: "dynamic",
        data: { title: `Print ${lang}` },
        view: () => undefined,
      });
    },
  };
  const app = createSite(collection.toSource(), { i18n }).plugins(print);
  const pages = [page("/about")];
  const get = handlerOf(app, pages);
  await get("/");

  expect(readInRoutes).toContain("read the final list in `deriveRoutes`");
  expect(seen).toEqual({ en: ["/about", "/404"], cn: ["/cn/about", "/cn/404"] });
  expect(await (await get("/cn/print/cn/about.txt")).text()).toBe("print of /cn/about");
  const paths = await pathsOf(app, pages);
  expect(paths).toEqual(expect.arrayContaining(["/print/about.txt", "/cn/print/cn/about.txt"]));
  const routes = getSiteContext().getPageRoutes();
  const derived = routes.filter((route: PageRoute) => route.path.endsWith("/print-index"));
  expect(derived.map((route) => [route.path, route.lang, route.data])).toEqual([
    ["/print-index", "en", { title: "Print en" }],
    ["/cn/print-index", "cn", { title: "Print cn" }],
  ]);
});

test("a page rendered on demand has the request, and its data and `transformPage` see its route", async () => {
  const requests: (string | undefined)[] = [];
  const envs: unknown[] = [];
  const app = createSite(collection.toSource())
    .plugins({
      name: "test",
      routes({ createView }) {
        createView({
          path: "/me",
          render: "dynamic",
          data: ({ request }) => ({ title: request?.headers.get("x-user") ?? "nobody" }),
          view: ({ request }) => (
            requests.push(request?.headers.get("x-user") ?? undefined),
            { type: "me", props: {} }
          ),
        });
      },
      transformPage: (_data, env) => void envs.push(env.route ? env.route.path : env.page.url),
    })
    .config({ site: { name: "Docs" } });
  const get = handlerOf(app);
  const response = await get("/me", { headers: { "x-user": "fuma" } });
  expect(await mainOf(response)).toBe("view:fuma");
  expect(
    (await (await get(toPageDataPath("/me"), { headers: { "x-user": "vue" } })).json()).pageData,
  ).toEqual({ title: "vue" });
  expect(requests).toEqual(["fuma", "vue"]);
  expect(envs).toContain("/me");

  // The context reads the page data without a request, so the title is "nobody".
  const ctx = getSiteContext();
  const me = ctx.getPageRoutes().find((route) => route.path === "/me")!;
  expect(await ctx.getPageData(me, "/me")).toEqual({ title: "nobody" });
});

test("the home of a language is its first page without a page at its root", async () => {
  const noIndex = collectionOf({
    "guide/meta.json": { title: "Guide" },
    "guide/install.mdx": { title: "Install" },
  });
  const app = createSite(noIndex.toSource(), {
    i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", hideLocale: "never" }),
  });
  const site: SiteData = await (await handlerOf(app)(toSiteDataPath("cn"))).json();
  expect(site.layoutProps.nav?.url).toBe("/cn/guide/install");
  expect(getSiteContext().getHomeUrl("en")).toBe("/en/guide/install");
});
