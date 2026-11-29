import { expect, test } from "vitest";
import { defineComponent, h, type PropType } from "vue";
import { getSiteContext } from "../../src/site/context";
import { VueshoError } from "../../src/site/error";
import { createSite } from "../../src/site/site";
import { recommendedPreset } from "../../src/plugins/preset";
import { toPageDataPath } from "../../src/pages/app-data";
import type { PageContent } from "../../src/site/types";
import type { ContentPage } from "../../src/app/index";
import type { Theme } from "../../src/app/theme";
import { createClientBuild, serve, createFetchHandler } from "@vuesho/testing/serve";
import { collection, noteFiles, notesPlugin, payloadOf, serveWithTheme } from "../sites";

test("a route pattern matches its params, its literal text and its rest param, and lists its static paths", async () => {
  const echo = (_request: Request, { params }: { params: object }) => Response.json(params);
  const site = serve(
    createSite(collection.toSource()).plugins({
      name: "patterns",
      routes({ createApi }) {
        createApi({ path: "/packages/[pkg]-v[version]", GET: echo });
        createApi({ path: "/api/[name]", GET: echo });
        createApi({ path: "/i18n/[lang]/[...slugs]", GET: echo });
        createApi({ path: "/a.(b)", GET: () => new Response("literal") });
        // The Markdown of a page, at a rest param before a suffix.
        createApi({ path: "/[...path].md", GET: echo });
        createApi({
          path: "/print/[...slugs]",
          render: "static",
          staticParams: () => [{ slugs: ["a", "b"] }, { slugs: ["c"] }],
          GET: echo,
        });
        createApi({
          path: "/files/[...path]",
          render: "static",
          staticParams: [{ path: [] }],
          GET: echo,
        });
        createApi({
          path: "/versions/[pkg]-v[version]/[...file].txt",
          render: "static",
          staticParams: [{ pkg: "vue", version: "3", file: ["api", "index"] }],
          GET: echo,
        });
      },
    }),
  );
  const json = async (path: string) => {
    const response = await site(path);
    return response.ok ? response.json() : response.status;
  };
  expect(await json("/packages/react-dom-v19.1")).toEqual({ pkg: "react-dom", version: "19.1" });
  // A param is the segment as the request has it, decoded once.
  expect(await json("/api/hello%20there")).toEqual({ name: "hello there" });
  expect(await json("/i18n/en/a/b")).toEqual({ lang: "en", slugs: ["a", "b"] });
  expect(await json("/guide/install.md")).toEqual({ path: ["guide", "install"] });
  expect(await json("/.md")).toBe(404);
  expect(await (await site("/a.(b)")).text()).toBe("literal");
  expect(await json("/aX(b)")).toBe(404);
  // A rest param that matches no segment is an empty list.
  expect(await json("/files")).toEqual({ path: [] });
  expect(
    (await site.build()).paths.filter((path) => /^\/(print|files|versions)/.test(path)),
  ).toEqual(["/print/a/b", "/print/c", "/files", "/versions/vue-v3/api/index.txt"]);
});

test("the most specific route answers a path: a literal, then a param, then a rest param", async () => {
  const answer = (path: string) => () => new Response(path);
  const routes = (...paths: string[]) =>
    serve(
      createSite({ files: [] }).plugins({
        name: "routes",
        routes({ createApi }) {
          for (const path of paths) createApi({ path, GET: answer(path) });
        },
      }),
    );
  const site = routes("/[...path]", "/[...path].md", "/[slug]", "/v[version]", "/about", "/");
  const at = async (get: ReturnType<typeof routes>, path: string) => (await get(path)).text();
  expect(await at(site, "/")).toBe("/");
  expect(await at(site, "/about")).toBe("/about");
  expect(await at(site, "/v1")).toBe("/v[version]");
  expect(await at(site, "/a.md")).toBe("/[slug]");
  expect(await at(site, "/a/b.md")).toBe("/[...path].md");
  expect(await at(site, "/a/b")).toBe("/[...path]");
  expect(await at(routes("/[a]/[b]", "/[z]/x"), "/q/x")).toBe("/[z]/x");
  expect(await at(routes("/[...path].txt", "/files/[...path]"), "/files/a.txt")).toBe(
    "/files/[...path]",
  );
  // A rest param alone matches no segment too, after a route without it.
  expect(await at(routes("/docs/[...path]"), "/docs")).toBe("/docs/[...path]");
  expect(await at(routes("/docs/[...path]", "/docs"), "/docs")).toBe("/docs");
  expect(await at(routes("/[name]", "/pkg-[name]"), "/pkg-a")).toBe("/pkg-[name]");
});

test("the most specific route and view answer a path, whatever the order they were created in", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "routes",
      routes({ createApi, createView }) {
        createApi({ path: "/api/[name]", GET: () => new Response("param") });
        createApi({
          path: "/api/v[version]",
          GET: (_r, { params }) => new Response(params.version),
        });
        createApi({ path: "/api/special", GET: () => new Response("special") });
        createView({ path: "/tags/[...rest]", view: () => ({ type: "rest", props: {} }) });
        createView({ path: "/tags/[tag]", view: () => ({ type: "tag", props: {} }) });
        createView({
          path: "/[a]/x-[b]",
          staticParams: [{ a: "y", b: "z" }],
          view: () => ({ type: "two", props: {} }),
        });
      },
    }),
  );
  expect(await (await site("/api/special")).text()).toBe("special");
  expect(await (await site("/api/v2")).text()).toBe("2");
  expect(await (await site("/api/other")).text()).toBe("param");
  const typeOf = async (path: string) =>
    ((await (await site(toPageDataPath(path))).json()) as { type: string }).type;
  expect(await typeOf("/tags/news")).toBe("tag");
  expect(await typeOf("/tags/a/b")).toBe("rest");
  expect(await typeOf("/y/x-z")).toBe("two");
  expect((await site.build()).paths).toContain("/y/x-z");
});

test("a param of a route has a name of any characters but brackets and slashes, as a param of a content file", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "routes",
      routes({ createApi, createView }) {
        createApi({
          path: "/api/[tag-name]",
          GET: (_r, { params }) => new Response(params["tag-name"]),
        });
        createView({
          path: "/tags/[tag-name]",
          staticParams: [{ "tag-name": "news" }],
          view: ({ params }) => ({ type: "tag", props: { tag: params["tag-name"] } }),
        });
      },
    }),
  );
  expect(await (await site("/api/news")).text()).toBe("news");
  const content = (await (await site(toPageDataPath("/tags/news"))).json()) as { params: object };
  expect(content.params).toEqual({ "tag-name": "news" });
});

test("gives the app the data routes of plugins", async () => {
  const seen: unknown[] = [];
  const handler = createFetchHandler({
    site: createSite(collection.toSource()).plugins({
      name: "data",
      routes({ createDataRoute }) {
        createDataRoute({ path: "/api/stars", load: () => ({ stars: 42 }) });
        createDataRoute({
          path: "/api/user/[name]",
          render: "dynamic",
          load: ({ params }) => params,
        });
        createDataRoute({ path: "/api/none", load: () => undefined });
        createDataRoute({ path: "/api/news", shared: true, load: () => ({ text: "v2" }) });
      },
    }),
    assets: createClientBuild(),
    async render({ load }) {
      await load("/api/news");
      // The route runs once per page, so the second load reuses the first result.
      seen.push(await load("/api/stars"), await load("/api/stars"));
      seen.push(await load("/api/user/fuma"), await load("/api/none"), await load("/api/unknown"));
      return { html: "" };
    },
  });
  const request = (path: string) => handler(new Request(`http://localhost${path}`));

  const html = await (await request("/")).text();
  expect(seen).toEqual([{ stars: 42 }, { stars: 42 }, { name: "fuma" }, undefined, undefined]);
  expect(payloadOf(html).loaded).toEqual({
    "/api/stars": { stars: 42 },
    "/api/user/fuma": { name: "fuma" },
    // The server reads the page data for the status of the response.
    "/_vuesho/pages/index.json": expect.objectContaining({ kind: "content", url: "/" }),
  });
  // A shared route is not in the page. The page preloads it and names it, so the app reads it before it hydrates.
  expect(html).toContain(
    '<link rel="preload" href="/api/news" as="fetch" crossorigin="anonymous">',
  );
  // The page names the routes read without a value, so the app doesn't request them. The document reads the site data,
  // which is shared, for its color mode.
  expect(payloadOf(html)).toMatchObject({
    shared: ["/api/news", "/_vuesho/site/en.json"],
    missing: ["/api/none", "/api/unknown"],
  });

  expect(await (await request("/api/stars")).json()).toEqual({ stars: 42 });
  expect((await request("/api/none")).status).toBe(404);
});

test("generates a data route at build time, unless it renders on demand", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "data",
      routes({ createApi, createDataRoute }) {
        createDataRoute({ path: "/api/stars.json", load: () => ({ stars: 42 }) });
        createDataRoute({ path: "/api/live.json", render: "dynamic", load: () => ({ now: 1 }) });
        createApi({ path: "/api/handler.json", GET: () => Response.json({}) });
      },
    }),
  );
  const { paths } = await site.build();
  expect(paths).toContain("/api/stars.json");
  expect(paths).not.toContain("/api/live.json");
  expect(paths).not.toContain("/api/handler.json");
});

test("redirects where a hook of the router sent the page, to a page or to a route", async () => {
  // The pages have no body, so the app renders them without the modules of a browser build.
  const Layout = defineComponent({
    props: { page: { type: Object as PropType<ContentPage>, required: true } },
    setup: (props) => () => h("main", props.page.pageData.title),
  });
  const appTheme: Theme = {
    layouts: { default: Layout },
    NotFound: defineComponent(() => () => h("main", "Not found")),
    enhanceApp({ router }) {
      router.beforeEach((to) => {
        if (to.path === "/guide/install") return "/?from=install";
        if (to.path === "/old") return "/api/status";
      });
    },
  };
  const site = createSite({
    files: [
      { type: "page", path: "index.md", data: { title: "Home" } },
      { type: "page", path: "guide/install.md", data: { title: "Install" } },
      { type: "page", path: "old.md", data: { title: "Old" } },
    ],
  }).plugins({
    name: "status",
    routes({ createApi }) {
      createApi({ path: "/api/status", GET: () => Response.json({ ok: true }) });
    },
  });
  const get = serve(site, { base: "/docs/", app: { theme: appTheme } });

  const response = await get("/docs/guide/install");
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe("/docs/?from=install");
  expect((await get("/docs/old")).headers.get("Location")).toBe("/docs/api/status");
  const home = await get("/docs/");
  expect(home.status).toBe(200);
  expect(await home.text()).toContain("<main>Home</main>");
  // A static host can't redirect, so the generated page sends the browser on.
  const { files } = await get.build();
  expect(String(files.get("/guide/install/index.html"))).toContain(
    'content="0; url=/docs/?from=install"',
  );
});

const api = serveWithTheme(
  createSite(collection.toSource()).plugins({
    name: "api",
    routes({ createApi }) {
      createApi({
        path: "/api/pages",
        GET: () => Response.json(this.getPages().map((p) => p.url)),
      });
      createApi({
        path: "/api/echo/[name]",
        POST: (_request, { params }) => Response.json(params),
      });
      createApi({ path: "/api/any", ALL: (request) => new Response(request.method) });
    },
    middleware: {
      async handle(_request, next) {
        const response = await next();
        const out = new Response(response.body, response);
        out.headers.set("x-test", "1");
        return out;
      },
    },
  }),
);

test("serves API routes of plugins by method", async () => {
  expect((await (await api("/api/pages")).json()).sort()).toEqual(["/", "/guide/install"]);
  expect(await (await api("/api/echo/vue", { method: "POST" })).json()).toEqual({ name: "vue" });
  expect(await (await api("/api/any", { method: "DELETE" })).text()).toBe("DELETE");
});

test("a middleware changes the response that `next()` gives it", async () => {
  expect((await api("/guide/install")).headers.get("x-test")).toBe("1");
});

test("a static route never runs on demand: it answers the paths it lists only", async () => {
  let runs = 0;
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "files",
      routes({ createApi, createDataRoute }) {
        createApi({
          path: "/files/[name].txt",
          render: "static",
          staticParams: () => (runs++, [{ name: "a" }, { name: "b" }]),
          GET: (_request, { params }) => new Response(params.name),
        });
        createDataRoute({
          path: "/values/[name].json",
          staticParams: [{ name: "a" }],
          load: ({ params }) => ({ name: params.name }),
        });
        createApi({
          path: "/mixed/[name].txt",
          render: "static",
          staticParams: [{ name: "a" }],
          GET: () => new Response("file"),
        });
        createApi({ path: "/mixed/[name].txt", GET: () => new Response("on demand") });
      },
    }),
  );
  for (const get of [site, site.prerenderer]) {
    expect(await (await get("/files/a.txt")).text()).toBe("a");
    expect((await get("/files/c.txt")).status).toBe(404);
    expect(await (await get("/values/a.json")).json()).toEqual({ name: "a" });
    expect((await get("/values/b.json")).status).toBe(404);
    expect(await (await get("/mixed/a.txt")).text()).toBe("file");
  }
  expect(await (await site("/mixed/b.txt")).text()).toBe("on demand");
  expect((await site("/files/c.txt", { method: "POST" })).status).toBe(404);
  // Once per start: the server's, which the build shares and aborts when it ends, and the server's next start.
  expect(runs).toBe(2);
  expect((await site("/_vuesho/pages/guide/install.json")).status).toBe(200);
  expect((await site("/_vuesho/pages/nothing.json")).status).toBe(404);
});

test("a route made from a page follows its page: a file of each page the build generates, on demand for the others", async () => {
  const requests: (string | undefined)[] = [];
  const page = (path: string) => ({ type: "page" as const, path, data: { title: path } });
  const site = serve(
    createSite({
      docs: { files: [page("docs/a.md")] },
      live: { files: () => [page("live/b.md")] },
    }).plugins({
      name: "copies",
      routes({ createApi, createDataRoute }) {
        const pages = () => this.getPages().map((each) => ({ path: each.url.slice(1).split("/") }));
        const page = (params: { path: string[] }) => `/${params.path.join("/")}`;
        createApi({
          path: "/copy/[...path]",
          page,
          staticParams: pages,
          GET: (_request, { params }) => new Response(`copy of ${page(params)}`),
        });
        createDataRoute({
          path: "/values/[...path]",
          page,
          staticParams: pages,
          load: ({ params, request }) => (requests.push(request?.url), { path: params.path }),
        });
      },
    }),
  );
  const { paths } = await site.build();
  expect(paths.filter((path) => /^\/(copy|values)\//.test(path)).sort()).toEqual([
    "/copy/docs/a",
    "/values/docs/a",
  ]);
  expect(await (await site("/copy/live/b")).text()).toBe("copy of /live/b");
  expect(await (await site("/copy/docs/a")).text()).toBe("copy of /docs/a");
  // A path whose page doesn't exist has no answer from the route.
  expect((await site("/copy/missing")).status).toBe(404);
  requests.length = 0;
  await site("/values/docs/a");
  await site("/values/live/b");
  expect(requests).toEqual([undefined, "http://localhost/values/live/b"]);
});

test("a route made from a page with a param and without `staticParams` fails when the site starts", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "copies",
      routes({ createApi }) {
        createApi({
          path: "/copy/[...path]",
          page: (params) => `/${params.path.join("/")}`,
          GET: () => new Response(""),
        });
      },
    }),
  );
  await expect(site("/")).rejects.toThrow(
    'The API route "/copy/[...path]" of the plugin "copies" follows its page, so the build generates the paths it lists whose page the build generates, and it lists no `staticParams`',
  );
});

test("a route on demand with `staticParams` fails when the site starts, naming it", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "files",
      routes({ createApi }) {
        createApi({
          path: "/files/[name].txt",
          render: "dynamic",
          staticParams: [{ name: "a" }],
          GET: () => new Response("file"),
        });
      },
    }),
  );
  await expect(site("/files/a.txt")).rejects.toThrow(
    'The API route "/files/[name].txt" of the plugin "files" renders on demand and lists `staticParams`',
  );
});

test("a middleware gets the page a request is for, of each route that serves it too", async () => {
  const pages: string[] = [];
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins(
      {
        name: "site:session",
        middleware: {
          async handle(_request, next, { page }) {
            pages.push(page);
            return next();
          },
        },
      },
      {
        name: "og",
        routes({ createApi }) {
          createApi({
            path: "/og/[...path].png",
            render: "dynamic",
            page: (params) => `/${params.path.join("/")}`,
            GET: () => new Response("png"),
          });
        },
      },
      recommendedPreset(),
    ),
  );
  await site("/guide/install");
  await site(toPageDataPath("/guide/install"));
  await site(toPageDataPath("/"));
  await site("/guide/install.md");
  await site("/og/guide/install.png");
  await site("/api/nothing");
  expect(pages).toEqual([
    "/guide/install",
    "/guide/install",
    "/",
    "/guide/install",
    "/guide/install",
    "/api/nothing",
  ]);
});

test("gives server code in a request the context of the site serving it, with two sites", async () => {
  const siteNamed = (name: string) =>
    createSite(collection.toSource())
      .plugins({
        name: "who",
        routes({ createApi }) {
          createApi({
            path: "/api/who",
            async GET() {
              // A request of the other site runs meanwhile.
              await new Promise((resolve) => setTimeout(resolve, 5));
              return new Response(getSiteContext().site.name);
            },
          });
        },
      })
      .config({ site: { name } });
  const [a, b] = [siteNamed("A"), siteNamed("B")].map((site) =>
    createFetchHandler({
      site,
      assets: createClientBuild(),
    }),
  );
  const who = async (handler: typeof a) =>
    (await handler!(new Request("http://localhost/api/who"))).text();
  expect(await Promise.all([who(a), who(b), who(a), who(b)])).toEqual(["A", "B", "A", "B"]);
  // Outside a request, the context is of the site that served last.
  await who(a);
  expect(getSiteContext().site.name).toBe("A");
});

test("the document has the content of its page from the context, whatever route is at the path of its data", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "shadow",
      routes({ createApi }) {
        // This route is more specific than the route of the page data, and sits at the path of the data of a page.
        createApi({ path: "/_vuesho/pages/guide/[name].json", GET: () => new Response("other") });
      },
    }),
  );
  const response = await site("/guide/install");
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("<h1>Install</h1>");
  expect(payloadOf(html).loaded[toPageDataPath("/guide/install")]).toMatchObject({
    url: "/guide/install",
  });
});

test("a data route whose `load` throws an error of Vuesho fails the page that reads it, under one prefix", async () => {
  const handler = createFetchHandler({
    site: createSite(collection.toSource()).plugins([
      {
        name: "stars",
        routes: ({ createDataRoute }) =>
          createDataRoute({
            path: "/api/stars.json",
            load: () => {
              throw new VueshoError("No stars", { file: "stars.json" });
            },
          }),
      },
    ]),
    assets: createClientBuild(),
    render: async ({ load }) => ({ html: String(await load("/api/stars.json")) }),
  });
  await expect(handler(new Request("http://localhost/guide/install"))).rejects.toThrow(
    /^\[Vuesho\] The page "\/guide\/install" failed to render: stars\.json: No stars$/,
  );
});

test("serves the pages of plugins as views", async () => {
  const posts: Record<string, string> = { hello: "Hello", bye: "Bye" };
  const blog = serveWithTheme(
    createSite(collection.toSource())
      .plugins(
        {
          name: "blog",
          routes({ createView }) {
            createView({
              path: "/blog",
              data: { title: "Blog" },
              view: () => ({ type: "blog", props: { posts: Object.keys(posts) } }),
            });
            createView({
              path: "/blog/[slug]",
              staticParams: Object.keys(posts).map((slug) => ({ slug })),
              data: ({ params }) => {
                const title = posts[params.slug];
                return title ? { title, description: "From the blog" } : undefined;
              },
              view: ({ params }) => {
                const title = posts[params.slug];
                return title ? { type: "post", props: { title } } : undefined;
              },
            });
          },
        },
        recommendedPreset(),
      )
      .config({ site: { name: "Docs", baseUrl: "https://example.com" } }),
  );

  const content: PageContent = {
    url: "/blog/hello",
    build: "/assets/entry.js",
    kind: "view",
    type: "post",
    params: { slug: "hello" },
    props: { title: "Hello" },
    pageData: { title: "Hello", description: "From the blog" },
    head: expect.arrayContaining([
      { tag: "title", content: "Hello | Docs" },
      { tag: "meta", attrs: { name: "description", content: "From the blog" } },
      { tag: "meta", attrs: { property: "og:description", content: "From the blog" } },
    ]),
  };
  const html = await (await blog("/blog/hello")).text();
  expect(html).toContain("<title>Hello | Docs</title>");
  expect(payloadOf(html).loaded).toEqual({ "/_vuesho/pages/blog/hello.json": content });
  expect(await (await blog("/_vuesho/pages/blog/hello.json")).json()).toEqual(content);
  expect(await (await blog("/blog")).text()).toContain("<title>Blog | Docs</title>");

  expect((await blog("/blog/nope")).status).toBe(404);
  expect((await blog("/_vuesho/pages/blog/nope.json")).status).toBe(404);

  expect((await blog.build()).paths).toEqual(
    expect.arrayContaining([
      "/blog",
      "/blog/hello",
      "/blog/bye",
      "/_vuesho/pages/blog.json",
      "/_vuesho/pages/blog/bye.json",
    ]),
  );
  expect(await (await blog("/sitemap.xml")).text()).toContain(
    "<loc>https://example.com/blog/hello</loc>",
  );
});

test("sends the props of a view and the frontmatter of a page as JSON, the same on the server", async () => {
  let rendered: PageContent | undefined;
  const handler = createFetchHandler({
    site: createSite({ files: noteFiles() }).plugins(notesPlugin, {
      name: "dated",
      routes({ createView }) {
        createView({
          path: "/dated",
          view: () => ({ type: "dated", props: { date: new Date("2026-01-02T00:00:00Z") } }),
        });
      },
    }),
    assets: createClientBuild({ entry: "/assets/entry.js" }),
    async render({ path, load }) {
      rendered = await load<PageContent>(toPageDataPath(path));
      return { html: "" };
    },
  });
  const response = await handler(new Request("http://localhost/dated"));
  // The server renders with what the browser receives, so a date is a string in both.
  expect(payloadOf(await response.text()).loaded["/_vuesho/pages/dated.json"]).toEqual(rendered);
  expect(rendered).toMatchObject({ type: "dated", props: { date: "2026-01-02T00:00:00.000Z" } });
});

test("gives the pages of a view their data, from their params and language", async () => {
  const tags = serveWithTheme(
    createSite(collection.toSource())
      .plugins({
        name: "tags",
        routes({ createView }) {
          createView({
            path: "/tags/[tag]",
            staticParams: [{ tag: "news" }],
            view: ({ params }) => ({ type: "tag", props: { tag: params.tag } }),
            data: ({ params, lang }) => ({ title: `Posts tagged ${params.tag} (${lang})` }),
          });
          createView({
            path: "/about-us",
            data: { title: "About" },
            view: () => ({ type: "about", props: {} }),
          });
        },
      })
      .config({ site: { name: "Docs" } }),
  );
  const content: PageContent = await (await tags("/_vuesho/pages/tags/news.json")).json();
  expect(content.pageData).toEqual({ title: "Posts tagged news (en)" });
  expect(await (await tags("/tags/news")).text()).toContain(
    "<title>Posts tagged news (en) | Docs</title>",
  );
  expect(await (await tags("/about-us")).text()).toContain("<title>About | Docs</title>");
});

test("a view without params at the URL of a content page fails when the site starts", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "install",
      routes({ createView }) {
        createView({ path: "/guide/install", view: () => ({ type: "install", props: {} }) });
      },
    }),
  );
  await expect(site("/")).rejects.toThrow(
    'A view of the plugin "install" at "/guide/install" renders "/guide/install", the URL of the content page "guide/install.mdx", and a URL has one page: give one of them another path.',
  );
  const params = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "any",
      routes({ createView }) {
        createView({
          path: "/guide/[name]",
          view: ({ params }) => ({ type: "any", props: { name: params.name } }),
        });
      },
    }),
  );
  const install: PageContent = await (await params("/_vuesho/pages/guide/install.json")).json();
  expect(install).toMatchObject({ kind: "content", url: "/guide/install" });
  const other: PageContent = await (await params("/_vuesho/pages/guide/other.json")).json();
  expect(other).toMatchObject({ type: "any", props: { name: "other" } });
});

test("a view that returns nothing for one of its `staticParams` names itself", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "blog",
      routes({ createView }) {
        createView({
          path: "/blog/[slug]",
          staticParams: [{ slug: "a" }, { slug: "b" }],
          view: ({ params }) => (params.slug === "a" ? { type: "post", props: {} } : undefined),
        });
      },
    }),
  );
  await expect(site("/blog/b")).rejects.toThrow(
    'A view of the plugin "blog" at "/blog/[slug]" returns nothing for "/blog/b", which its `staticParams` list',
  );
  expect((await site("/blog/c")).status).toBe(404);
});

test("a request served at another path keeps the fields of its platform, which srvx gives a request", async () => {
  const handler = createFetchHandler({
    site: createSite(collection.toSource()).plugins({
      name: "platform",
      middleware: {
        handle: (request, next) =>
          next(new URL(request.url).pathname === "/latest" ? "/api/env" : undefined),
      },
      routes({ createApi }) {
        createApi({
          path: "/api/env",
          POST: (request) => {
            const { runtime, ip, waitUntil } = request as Request & Record<string, any>;
            waitUntil(Promise.resolve());
            return Response.json({ env: runtime.cloudflare.env, ip });
          },
        });
      },
    }),
    assets: createClientBuild(),
  });
  const waited: Promise<unknown>[] = [];
  const request = (path: string) =>
    Object.assign(new Request(`http://localhost${path}`, { method: "POST" }), {
      runtime: { name: "cloudflare", cloudflare: { env: { KEY: "value" } } },
      ip: "203.0.113.1",
      waitUntil: (promise: Promise<unknown>) => waited.push(promise),
    });
  // Rewritten by a middleware, and a non-`GET` request at another spelling of a path, which isn't redirected.
  for (const path of ["/latest", "/api/env/"]) {
    expect(await (await handler(request(path))).json()).toEqual({
      env: { KEY: "value" },
      ip: "203.0.113.1",
    });
  }
  expect(waited).toHaveLength(2);
});

test("`HEAD` falls back to `GET`", async () => {
  const site = createSite({ files: [] }).plugins({
    name: "head",
    routes({ createApi }) {
      createApi({
        path: "/api/greeting",
        GET: () => new Response("Hello", { headers: { "x-greeting": "1" } }),
      });
    },
  });
  const response = await serve(site)("/api/greeting", { method: "HEAD" });
  expect(response.status).toBe(200);
  expect(response.headers.get("x-greeting")).toBe("1");
});
