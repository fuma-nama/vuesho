// These tests keep what reviews of the server found from coming back: one path per page, routes that answer by
// method, rewrites, and setups that fail at the start with a message.
import { expect, onTestFinished, test, vi } from "vitest";
import type { Plugin } from "../../src/site/plugin";
import { createSite, type Site } from "../../src/site/site";
import { recommendedPreset } from "../../src/plugins/preset";
import type { PageContent } from "../../src/site/types";
import { collectionOf } from "../collection";
import { serve } from "@vuesho/testing/serve";

const collection = collectionOf({
  "index.mdx": { title: "Home" },
  "guide/install.mdx": { title: "Install" },
  "guide/my page.mdx": { title: "My page" },
  "guide/100%.mdx": { title: "Percent" },
  "private/secret.mdx": { title: "Secret" },
});
const docs = () => collection.toSource();

const titleOf = async (response: Response) =>
  response.status === 200 ? /<h1>(.*?)<\/h1>/.exec(await response.text())?.[1] : response.status;

test("a page has one path, however a request spells it", async () => {
  const get = serve(createSite(docs()).config({ site: { baseUrl: "https://example.com" } }));

  expect(await titleOf(await get("/guide/install"))).toBe("Install");
  for (const path of ["/guide/install/", "//guide///install", "/guide/%69nstall"]) {
    const response = await get(`${path}?tab=1`);
    expect(response.status, path).toBe(308);
    expect(response.headers.get("Location")).toBe("/guide/install?tab=1");
  }
  expect(await titleOf(await get("/guide/my%20page"))).toBe("My page");
  // The path is decoded once, so `%25` is a percent sign and not the start of another escape.
  expect(await titleOf(await get("/guide/100%25"))).toBe("Percent");
  expect(await titleOf(await get("/guide/%2541"))).toBe(404);

  // An encoded separator would make a second path to the page, one that gets past a check on the first.
  expect(await titleOf(await get("/private%2Fsecret"))).toBe(404);
  expect(await titleOf(await get("/private%252Fsecret"))).toBe(404);
  expect((await get("/_vuesho/pages/private%2Fsecret.json")).status).toBe(404);
  expect((await get("/guide/%E0%A4%A")).status).toBe(404);
  const html = await (await get("/%5Cevil.example/x")).text();
  expect(html).not.toContain("https://evil.example");
});

test("with `trailingSlash`, the URL of a path ends with a slash unless the path has a file extension", async () => {
  const ping: Plugin = {
    name: "ping",
    routes({ createApi }) {
      createApi({
        path: "/api/ping",
        render: "static",
        GET: () => new Response("pong"),
        POST: () => new Response("posted"),
      });
      createApi({
        path: "/api/urls.json",
        render: "static",
        GET: () =>
          Response.json(
            ["/guide/install", "/api/ping", "/llms.txt"].map((path) => this.addBasePath(path)),
          ),
      });
    },
  };
  const app = createSite(docs())
    .plugins(recommendedPreset(), ping)
    .config({ site: { baseUrl: "https://example.com" } });
  const get = serve(app, { base: "/docs/", trailingSlash: true });
  expect(await titleOf(await get("/docs/guide/install/"))).toBe("Install");
  for (const path of ["/docs/guide/install", "/docs/guide//install"]) {
    const response = await get(`${path}?tab=1`);
    expect(response.status, path).toBe(308);
    expect(response.headers.get("Location")).toBe("/docs/guide/install/?tab=1");
  }
  expect(await titleOf(await get("/docs/"))).toBe("Home");
  expect((await get("/docs/llms.txt")).status).toBe(200);
  expect((await get("/docs/llms.txt/")).headers.get("Location")).toBe("/docs/llms.txt");
  // A route follows the rule of a page, since a link can't tell them apart. Another method than `GET` isn't
  // redirected, so it is answered at either URL.
  expect((await get("/docs/api/ping")).headers.get("Location")).toBe("/docs/api/ping/");
  expect(await (await get("/docs/api/ping/")).text()).toBe("pong");
  expect(await (await get("/docs/api/ping", { method: "POST" })).text()).toBe("posted");
  expect(await (await get("/docs/api/urls.json")).json()).toEqual([
    "/docs/guide/install/",
    "/docs/api/ping/",
    "/docs/llms.txt",
  ]);
  const html = await (await get("/docs/guide/install/")).text();
  expect(html).toContain('<link rel="canonical" href="https://example.com/docs/guide/install/">');
  expect(await (await get("/docs/sitemap.xml")).text()).toContain(
    "<loc>https://example.com/docs/guide/install/</loc>",
  );

  // Even with a preset that names pages `x.html`, a page is the index of its folder, which a host serves at `/x/`. The
  // build requests each path at its URL, so a route without an extension is no redirect, and the build warns that a
  // static host serves its file without the slash.
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => void warn.mockRestore());
  const built = serve(app, { trailingSlash: true });
  const { files } = await built.build();
  expect(files.has("/guide/install/index.html")).toBe(true);
  expect(await titleOf(await built.prerenderer("/guide/install/"))).toBe("Install");
  expect(files.get("/api/ping")).toEqual(new TextEncoder().encode("pong"));
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining(
      'a static host serves it at "/api/ping" only, while `trailingSlash` ends its URL with a slash',
    ),
  );
});

test("the page tree has the one form of a path, so the page on screen is found in it", async () => {
  const get = serve(createSite(docs()));
  const { tree } = (await (await get("/_vuesho/site/en.json")).json()) as {
    tree: { data: { children: { name: string; children?: { url: string }[] }[] } };
  };
  const urls = tree.data.children.flatMap((node) => node.children?.map((item) => item.url) ?? []);
  expect(urls).toEqual(expect.arrayContaining(["/guide/my page", "/guide/100%"]));
});

test("middleware sees the one form of a path", async () => {
  const seen: string[] = [];
  const guard: Plugin = {
    name: "guard",
    middleware: {
      async handle(request, next) {
        const { pathname } = new URL(request.url);
        seen.push(pathname);
        return pathname.startsWith("/private/") ? new Response("no", { status: 403 }) : next();
      },
    },
  };
  const get = serve(createSite(docs()).plugins(guard));

  expect((await get("/private/secret")).status).toBe(403);
  for (const path of ["//private/secret", "/private//secret/", "/private/%73ecret"]) {
    expect((await get(path)).headers.get("Location"), path).toBe("/private/secret");
    // Other methods aren't redirected, so the request continues in the one form.
    expect((await get(path, { method: "POST" })).status, path).toBe(403);
  }
  expect(new Set(seen)).toEqual(new Set(["/private/secret"]));
  expect((await get("/private%2Fsecret")).status).toBe(404);
});

test("lists and serves paths with spaces encoded once", async () => {
  const app = createSite(docs()).plugins({
    name: "blog",
    routes({ createView }) {
      createView({
        path: "/blog/[slug]",
        staticParams: [{ slug: "hello world" }],
        view: ({ params: { slug } }) => ({ type: "post", props: { slug } }),
      });
    },
  });
  const { paths: list } = await serve(app).build();
  expect(list).toEqual(
    expect.arrayContaining([
      "/guide/my%20page",
      "/_vuesho/pages/guide/my%20page.json",
      "/blog/hello%20world",
      "/_vuesho/pages/blog/hello%20world.json",
      "/guide/100%25",
    ]),
  );

  const get = serve(app);
  const view: PageContent = await (await get("/_vuesho/pages/blog/hello%20world.json")).json();
  expect(view).toMatchObject({ type: "post", props: { slug: "hello world" } });
});

test("a route answers the methods it handles, and leaves the others to the next one", async () => {
  const get = serve(
    createSite(docs()).plugins(
      {
        name: "first",
        routes({ createApi }) {
          createApi({ path: "/guide/[name]", POST: () => new Response("posted") });
          createApi({ path: "/api/items", POST: () => new Response("created") });
        },
      },
      {
        name: "second",
        routes({ createApi }) {
          createApi({ path: "/api/items", GET: () => Response.json(["a"]) });
        },
      },
    ),
  );

  expect(await titleOf(await get("/guide/install"))).toBe("Install");
  expect(await (await get("/guide/install", { method: "POST" })).text()).toBe("posted");
  expect(await (await get("/api/items")).json()).toEqual(["a"]);
  expect(await (await get("/api/items", { method: "POST" })).text()).toBe("created");
  expect((await get("/api/items", { method: "DELETE" })).status).toBe(405);
  expect((await get("/nothing", { method: "POST" })).status).toBe(404);
});

test("a page served at another URL by a rewrite has its content under that URL", async () => {
  const get = serve(
    createSite(docs()).plugins({
      name: "latest",
      middleware: {
        handle: (request, next) =>
          next(new URL(request.url).pathname === "/latest" ? "/guide/install?tab=1" : undefined),
      },
    }),
  );
  const html = await (await get("/latest")).text();
  expect(html).toContain("<h1>Install</h1>");
  // The browser is at `/latest`, so it finds the content it hydrates with under that path.
  const { loaded } = JSON.parse(/id="__VUESHO__">(.*?)<\/script>/.exec(html)![1]!);
  expect(Object.keys(loaded)).toEqual(["/_vuesho/pages/latest.json"]);
  expect(loaded["/_vuesho/pages/latest.json"].url).toBe("/guide/install");
});

test("refuses at the start what would fail or be ignored later", async () => {
  const start = (app: Site) => serve(app)("/");

  await expect(
    start(createSite(docs()).config({ site: { baseUrl: "docs.example.com" } })),
  ).rejects.toThrow("is not a URL");
  const x = collectionOf({ "x.mdx": { title: "X" } });
  await expect(start(createSite({ a: x.toSource(), b: x.toSource() }))).rejects.toThrow(
    'The sources "a" and "b" both have a file at "x.mdx"',
  );
  await expect(
    start(
      createSite({
        a: x.toSource({ baseDir: "docs" }),
        b: { baseDir: "/docs/", files: () => x.toSource().files },
      }),
    ),
  ).rejects.toThrow('The sources "a" and "b" both have a file at "docs/x.mdx"');

  const withRoute = (
    route: Parameters<Parameters<NonNullable<Plugin["routes"]>>[0]["createApi"]>[0],
  ) =>
    start(
      createSite(docs()).plugins({ name: "routes", routes: ({ createApi }) => createApi(route) }),
    );
  const GET = () => new Response();
  await expect(withRoute({ path: "/data/[id.json", GET })).rejects.toThrow(
    'The API route "/data/[id.json" of the plugin "routes" is invalid: `[id.json` has a bracket outside a param',
  );
  await expect(withRoute({ path: "/[...rest]/more", GET })).rejects.toThrow(
    "a rest param is the last param, in the last segment",
  );
  await expect(withRoute({ path: "/[...rest]-[x]", GET })).rejects.toThrow(
    "a rest param is the last param",
  );
  await expect(withRoute({ path: "/[a][b]", GET })).rejects.toThrow(
    "`[a][b]` has two params without text between them",
  );
  await expect(withRoute({ path: "/[a]/[a]", GET })).rejects.toThrow(
    "the param `a` is in it twice",
  );

  await expect(withRoute({ path: "/data/[id].json", render: "static", GET })).rejects.toThrow(
    'The API route "/data/[id].json" of the plugin "routes" is static, so the build generates the paths it lists, and it lists no `staticParams`: list them, or set `render: "dynamic"`',
  );
  const withData = (
    route: Parameters<Parameters<NonNullable<Plugin["routes"]>>[0]["createDataRoute"]>[0],
  ) =>
    start(
      createSite(docs()).plugins({
        name: "data",
        routes: ({ createDataRoute }) => createDataRoute(route),
      }),
    );
  await expect(withData({ path: "/data/[id].json", load: () => ({}) })).rejects.toThrow(
    'The data route "/data/[id].json" of the plugin "data" is static',
  );
  const listed = await withData({ path: "/data/[id].json", load: () => ({}), staticParams: [] });
  expect(listed.status).toBe(200);
  expect((await withRoute({ path: "/data/[id].json", GET })).status).toBe(200);

  const withParams = (path: string, staticParams: Record<string, string | string[]>[]) =>
    withRoute({ path, render: "static", staticParams, GET });
  await expect(withParams("/[pkg]-v[version]", [{ pkg: "vue" }])).rejects.toThrow(
    'The API route "/[pkg]-v[version]" of the plugin "routes" has the entry {"pkg":"vue"} in `staticParams`, which has no value for `version`.',
  );
  await expect(withParams("/[pkg]", [{ pkg: "vue", version: "3" }])).rejects.toThrow(
    "has `version`, which is not a param of the route",
  );
  await expect(withParams("/a/[x]", [{ x: "b/c" }])).rejects.toThrow(
    'has the entry {"x":"b/c"} in `staticParams`, which gives "/a/b/c", which the route doesn\'t match.',
  );
  await expect(withParams("/a/[x]/b", [{ x: "" }])).rejects.toThrow(
    "which the route doesn't match",
  );
  // A value of the other shape names the shape the route reads.
  await expect(withParams("/a/[...path]", [{ path: "b/c" }])).rejects.toThrow(
    'which gives "/a/b/c", where the route reads {"path":["b","c"]}.',
  );
  await expect(withParams("/a/[x]", [{ x: ["b"] }])).rejects.toThrow(
    'where the route reads {"x":"b"}.',
  );
  await expect(withParams("/a/[...path]", [{ path: ["b/c"] }])).rejects.toThrow(
    'where the route reads {"path":["b","c"]}.',
  );
  await expect(
    start(
      createSite(docs()).plugins({
        name: "tags",
        routes({ createView }) {
          // @ts-expect-error: a type error too, which a site without types doesn't see
          createView({ path: "/tags/[tag]", staticParams: [{ name: "x" }], view: () => undefined });
        },
      }),
    ),
  ).rejects.toThrow(
    'A view of the plugin "tags" at "/tags/[tag]" has the entry {"name":"x"} in `staticParams`, which has no value for `tag`.',
  );
  await expect(
    start(
      createSite(docs()).plugins({
        name: "tags",
        routes({ createView }) {
          createView({ path: "/tags/[tag]", render: "static", view: () => undefined });
        },
      }),
    ),
  ).rejects.toThrow(
    'A view of the plugin "tags" at "/tags/[tag]" is static, so the build generates the paths it lists, and it lists no `staticParams`: list them, or set `render: "dynamic"`',
  );
});

test("a start that failed is tried again", async () => {
  let calls = 0;
  const get = serve(
    createSite({
      files: () => {
        if (++calls === 1) throw new Error("the CMS is down");
        return [{ type: "page", path: "index.md", data: { title: "Home" } }];
      },
    }).plugins({ name: "html", getPageBody: () => ({ html: "" }) }),
  );

  await expect(get("/")).rejects.toThrow("the CMS is down");
  expect(await titleOf(await get("/"))).toBe("Home");
  expect(calls).toBe(2);
});
