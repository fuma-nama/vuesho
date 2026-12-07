import { expect, test, vi } from "vitest";
import { getSiteContext, getRuntime } from "../../src/site/context";
import type { AppShape, Plugin } from "../../src/site/plugin";
import { createSite, type Site } from "../../src/site/site";
import { toPageDataPath, toSiteDataPath } from "../../src/pages/app-data";
import { recommendedPreset } from "../../src/plugins/preset";
import { llmsPlugin } from "../../src/plugins/llms.txt";
import type { ServerOptions } from "../../src/server/handler";
import type { PageContent } from "../../src/site/types";
import { createFetchHandler } from "../../src/server/index";
import { collectionOf } from "../collection";
import { serve } from "@vuesho/testing/serve";
import { note, notesPlugin } from "../sites";

const titles = (pause?: () => Promise<void>): Plugin => ({
  name: "titles",
  routes({ createApi }) {
    createApi({
      path: "/api/titles",
      GET: async () => {
        const before = this.getPages().map((page) => page.data.title);
        await pause?.();
        const after = this.getPages().map((page) => page.data.title);
        return Response.json({ before, after, tree: this.getPageTree().children.length });
      },
    });
  },
});

type Build = Pick<ServerOptions, "routeRules" | "static">;

const pathsOf = async (app: Site, build: Build = {}) => (await serve(app, build).build()).paths;

test("a request reads the content as it was when it started, while a later one reads it again", async () => {
  const files = [note("index.md", "Home")];
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => (resume = resolve));
  let pausing = true;
  let reached!: () => void;
  const waiting = new Promise<void>((resolve) => (reached = resolve));
  const get = serve(
    createSite({ files: () => files }).plugins(
      notesPlugin,
      titles(() => {
        reached();
        return pausing ? paused : Promise.resolve();
      }),
    ),
  );

  const first = get("/api/titles");
  await waiting;

  files.push(note("second.md", "Second"));
  getSiteContext().invalidateLoader();
  pausing = false;
  expect(await (await get("/api/titles")).json()).toEqual({
    before: ["Home", "Second"],
    after: ["Home", "Second"],
    tree: 2,
  });

  resume();
  expect(await (await first).json()).toEqual({ before: ["Home"], after: ["Home"], tree: 1 });
});

test("a change of a source during a request waits for the next one", async () => {
  const files = [note("index.md", "Home")];
  const get = serve(
    createSite({ files: () => files }).plugins(
      notesPlugin,
      titles(async () => {
        files.push(note("second.md", "Second"));
        await getSiteContext().revalidateLoader();
      }),
    ),
  );
  expect(await (await get("/api/titles")).json()).toMatchObject({
    before: ["Home"],
    after: ["Home"],
  });
  expect(getSiteContext().getPages()).toHaveLength(2);
  expect((await get("/second")).status).toBe(200);
});

test("reading a dynamic source again reloads the browser once, through the server's reload", async () => {
  const reload = vi.fn();
  const files = [note("index.md", "Home")];
  const get = serve(
    createSite({ files: () => files }).plugins({
      name: "watch",
      routes({ createApi }) {
        createApi({
          path: "/api/changed",
          GET: async () => {
            files.push(note(`page-${files.length}.md`, "Page"));
            this.invalidateLoader();
            this.invalidateLoader();
            await this.revalidateLoader();
            return new Response("ok");
          },
        });
        createApi({
          path: "/api/stale",
          GET: () => {
            this.invalidateLoader();
            this.invalidateLoader();
            return new Response("ok");
          },
        });
      },
    }),
    { reload },
  );
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  await get("/api/changed");
  await settled();
  expect(reload).toHaveBeenCalledTimes(1);
  expect((await get("/page-1")).status).toBe(200);
  await get("/api/stale");
  await settled();
  expect(reload).toHaveBeenCalledTimes(2);
});

test("a dynamic source is read again once its `staleTime` passes, and its pages have a `Cache-Control`", async () => {
  let reads = 0;
  const files = [note("index.md", "Home")];
  const app = createSite({
    files: () => (reads++, files),
    staleTime: 60_000,
  }).plugins(notesPlugin, titles(), recommendedPreset());
  const get = serve(app);

  const page = await get("/");
  expect(page.headers.get("Cache-Control")).toBe("public, s-maxage=60");
  expect((await get(toPageDataPath("/"))).headers.get("Cache-Control")).toBe("public, s-maxage=60");
  expect((await get("/index.md")).headers.get("Cache-Control")).toBe("public, s-maxage=60");
  expect((await get("/api/titles")).headers.get("Cache-Control")).toBeNull();
  expect((await get("/missing")).headers.get("Cache-Control")).toBeNull();
  const ctx = getSiteContext();
  expect(ctx.getCacheControl(ctx.getPage("/")!)).toBe("public, s-maxage=60");

  const before = reads;
  await get("/");
  expect(reads).toBe(before);

  files.push(note("second.md", "Second"));
  expect((await get("/second")).status).toBe(404);
  await ctx.revalidateLoader();
  expect((await get("/second")).status).toBe(200);
});

test("a `staleTime` of 0 reads a dynamic source on every request, and sends no `Cache-Control`", async () => {
  let reads = 0;
  const files = [note("index.md", "Home")];
  const app = createSite({ files: () => (reads++, files), staleTime: 0 }).plugins(notesPlugin);
  const get = serve(app);
  const page = await get("/");
  expect(page.headers.get("Cache-Control")).toBeNull();
  expect(getSiteContext().getCacheControl(getSiteContext().getPage("/")!)).toBeUndefined();
  const before = reads;
  await get("/");
  await get(toPageDataPath("/"));
  expect(reads).toBe(before + 2);
  files.push(note("second.md", "Second"));
  expect((await get("/second")).status).toBe(200);
});

test("a read of unchanged files builds nothing again, in a `baseDir` too", async () => {
  const files = [note("index.md", "Home")];
  const app = createSite({ files: () => files, staleTime: 0, baseDir: "notes" }).plugins(
    notesPlugin,
  );
  const get = serve(app);
  expect((await get("/notes")).status).toBe(200);
  const loader = getSiteContext().getLoader();
  await get("/notes");
  expect(getSiteContext().getLoader()).toBe(loader);
  files.push(note("second.md", "Second"));
  expect((await get("/notes/second")).status).toBe(200);
  expect(getSiteContext().getLoader()).not.toBe(loader);
});

const viewAt = (
  path: string,
  options: { staticParams?: Record<string, string>[]; data?: { title: string } } = {},
): Plugin<AppShape, { views: Record<string, object> }> => ({
  name: `test:view${path}`,
  routes({ createView }) {
    createView({ path, ...options, view: () => ({ type: path, props: {} }) });
  },
});

async function mixedSite() {
  const docs = collectionOf({
    "index.mdx": { title: "Home" },
    "internal/secret.mdx": { title: "Secret" },
    "internal/open.mdx": { title: "Open" },
  });
  const reads = { count: 0 };
  const app = createSite({
    docs: docs.toSource({ baseDir: "docs" }),
    notes: {
      baseDir: "notes",
      files: () => (reads.count++, [note("first.md", "First"), note("pinned.md", "Pinned")]),
    },
  })
    .plugins(
      notesPlugin,
      viewAt("/about", { data: { title: "About" } }),
      viewAt("/posts/[slug]", { staticParams: [{ slug: "a" }, { slug: "b" }] }),
      recommendedPreset(),
    )
    .config({});
  return { app, reads };
}

test("a source gives the default by its kind: a static source is generated, a dynamic one renders on demand", async () => {
  const { app } = await mixedSite();
  const paths = await pathsOf(app);
  const ctx = getSiteContext();
  expect(ctx.getContentRender("docs")).toBe("static");
  expect(ctx.getContentRender("notes")).toBe("dynamic");
  expect(ctx.getContentRender()).toBe("dynamic");
  expect(ctx.getPageRender("/docs/internal/secret")).toBe("static");
  expect(ctx.getPageRender("/notes/first")).toBe("dynamic");
  expect(ctx.getPageRender("/posts/a")).toBe("static");
  expect(ctx.getPageRender("/posts/c")).toBeUndefined();

  expect(paths).toEqual(
    expect.arrayContaining(["/docs/internal/secret", toPageDataPath("/docs/internal/secret")]),
  );
  expect(paths).not.toContain("/notes/first");
  expect(paths).not.toContain(toPageDataPath("/notes/first"));
  expect(paths).not.toContain(toSiteDataPath("en"));
  expect(paths).not.toContain("/_vuesho/search/en.json");
});

test("the route rules override a page by its path, with every file made from it", async () => {
  const { app } = await mixedSite();
  const build: Build = {
    routeRules: {
      "/docs/internal/**": { prerender: false },
      "/docs/internal/open": { prerender: true },
      "/notes/pinned": { prerender: true },
      "/posts/b": { prerender: false },
      "/about": {},
    },
  };
  const paths = await pathsOf(app, build);
  const ctx = getSiteContext();

  for (const path of ["/docs", "/docs/internal/open", "/notes/pinned", "/posts/a", "/about"]) {
    expect(ctx.getPageRender(path)).toBe("static");
    expect(paths).toContain(path);
    expect(paths).toContain(toPageDataPath(path));
  }
  for (const path of ["/docs/internal/secret", "/notes/first", "/posts/b"]) {
    expect(ctx.getPageRender(path)).toBe("dynamic");
    expect(paths).not.toContain(path);
    expect(paths).not.toContain(toPageDataPath(path));
  }
  expect(ctx.getContentRender("docs")).toBe("dynamic");
  expect(paths).not.toContain(toSiteDataPath("en"));

  const get = serve(app, build);
  for (const path of ["/docs/internal/secret", "/posts/b"]) {
    expect((await get(path)).status).toBe(200);
    expect((await get(toPageDataPath(path))).status).toBe(200);
  }
  expect((await get("/posts/c")).status).toBe(404);

  const matched = await pathsOf(app, {
    routeRules: { "/docs/**": { prerender: false }, "/:page": { prerender: false } },
  });
  expect(matched).not.toContain("/docs");
  expect(matched).not.toContain("/about");
  expect(matched).toContain("/posts/a");

  const all = await pathsOf(app, { routeRules: { "/**": { prerender: false } } });
  expect(all).toEqual([]);
  expect(getSiteContext().getContentRender("docs")).toBe("dynamic");
});

test("a static output reads a dynamic source once and generates its pages", async () => {
  const { app, reads } = await mixedSite();
  const paths = await pathsOf(app, { static: true });
  const ctx = getSiteContext();
  expect(ctx.getContentRender()).toBe("static");
  expect(ctx.getPageRender("/notes/first")).toBe("static");
  expect(paths).toEqual(
    expect.arrayContaining([
      "/notes/first",
      toPageDataPath("/notes/first"),
      toSiteDataPath("en"),
      "/_vuesho/search/en.json",
    ]),
  );
  expect(reads.count).toBe(1);
});

test("a static output fails the build on what needs a server, naming each", async () => {
  const app = createSite({ files: [note("index.md", "Home"), note("secret.md", "Secret")] })
    .plugins(
      notesPlugin,
      {
        name: "guard",
        routes({ createApi }) {
          createApi({ path: "/api/session", GET: () => Response.json({}) });
          createApi({ path: "/api/feedback", render: "static", POST: () => Response.json({}) });
        },
        middleware: { handle: (_request, next) => next() },
      },
      viewAt("/search/[query]"),
    )
    .config({});
  const error = await pathsOf(app, {
    static: true,
    routeRules: { "/secret": { prerender: false } },
  }).catch((cause: Error) => cause);
  expect(error).toBeInstanceOf(Error);
  const { message } = error as Error;
  expect(message).toContain("The output is static, so no server renders on demand");
  expect(message).toContain(
    'A view of the plugin "test:view/search/[query]" at "/search/[query]" renders on demand',
  );
  expect(message).toContain('The route rules exclude the page "/secret" from prerendering');
  expect(message).toContain(
    'The API route "/api/session" of the plugin "guard" renders on demand: change the plugin or its options so that it needs no server, or leave the plugin out of the site.',
  );
  expect(message).toContain('The API route "/api/feedback" of the plugin "guard" handles POST');
});

test("a static output warns of a middleware that changed the status or the headers of a response it wrote", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const copy = (response: Response) => new Response(response.body, response);
  const site = createSite({ files: [note("index.md", "Home"), note("other.md", "Other")] })
    .plugins(
      notesPlugin,
      // It passes the response on, so it does nothing a file can't keep.
      { name: "passes", middleware: { handle: (_request, next) => next() } },
      // Its middleware answers a request that prefers Markdown, on by default.
      llmsPlugin(),
      // It changes only the body and `Vary`, which a file, the one form of its path, keeps or has no use for, like
      // a middleware that answers an agent with Markdown.
      {
        name: "negotiates",
        middleware: {
          async handle(_request, next) {
            const out = copy(await next());
            out.headers.append("Vary", "Accept");
            return out;
          },
        },
      },
      {
        name: "headers",
        middleware: {
          async handle(_request, next) {
            const out = copy(await next());
            out.headers.set("X-Frame-Options", "DENY");
            return out;
          },
        },
      },
    )
    .config({});
  await pathsOf(site, { static: true });
  const messages = warn.mock.calls.map(([message]) => String(message));
  expect(messages.filter((message) => message.includes("middleware"))).toEqual([
    expect.stringContaining(
      'the middleware of "headers" changed the status or the headers of "/" and ',
    ),
  ]);
  warn.mockRestore();
});

test("a static output warns of the paths whose response differs between readers, which get no file", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const json = (headers: Record<string, string>) => () => Response.json({}, { headers });
  const site = createSite({ files: [note("index.md", "Home")] })
    .plugins(notesPlugin, {
      name: "session",
      routes({ createApi }) {
        createApi({ path: "/api/a.json", render: "static", GET: json({ "Set-Cookie": "a=1" }) });
        createApi({ path: "/api/b.json", render: "static", GET: json({ Vary: "Cookie" }) });
        createApi({ path: "/api/c.json", render: "static", GET: json({}) });
      },
    })
    .config({});
  const paths = await pathsOf(site, { static: true });
  expect(paths).toContain("/api/c.json");
  expect(paths).not.toContain("/api/a.json");
  expect(warn.mock.calls.map(([message]) => String(message))).toContainEqual(
    expect.stringContaining(
      'The output is static, and "/api/a.json" and 1 more paths respond with `Set-Cookie` or vary with `Cookie`',
    ),
  );
  warn.mockRestore();
});

test("a file a `build` hook emits at a path the route rules exclude fails the build", async () => {
  const app = createSite({ files: [note("index.md", "Home")] })
    .plugins(notesPlugin, {
      name: "stats",
      build: ({ emitFile }) => emitFile("stats.json", "{}"),
    })
    .config({});
  await expect(pathsOf(app, { routeRules: { "/**": { prerender: false } } })).rejects.toThrow(
    'The plugin "stats" emits "/stats.json", which the route rules exclude from prerendering',
  );
  const paths = await pathsOf(app, {
    routeRules: { "/**": { prerender: false }, "/stats.json": { prerender: true } },
  });
  expect(paths).toEqual(["/stats.json"]);
});

test("a `build` hook negotiates a file of the output with another, on a header that matches a regular expression, which the build checks", async () => {
  const negotiating = (value: string) =>
    serve(
      createSite({ files: [note("index.md", "Home")] }).plugins(notesPlugin, {
        name: "home-text",
        build({ files, negotiate }) {
          const home = files.find((file) => file.path === "/")!;
          const text = files.find((file) => file.path === "/home.txt")!;
          negotiate(home, text, { header: "Accept", value });
        },
      }),
      { base: "/docs/", output: { "home.txt": "Home" } },
    ).build();
  expect((await negotiating("text/plain")).negotiated).toEqual([
    { url: "/docs/", to: "/docs/home.txt", header: "Accept", value: "^(?:text/plain)$" },
  ]);
  await expect(negotiating("text/(plain")).rejects.toThrow(
    'The plugin "home-text" negotiates "/" on `Accept` with the value "text/(plain", which is no regular expression',
  );
});

test("a page of a dynamic source at the path of a page route is not a page of the context, and no listing has it", async () => {
  const files = [note("index.md", "Home"), note("about.md", "About of the source")];
  const get = serve(
    createSite({ files: () => files })
      .plugins(
        notesPlugin,
        {
          name: "about",
          routes({ createView }) {
            createView({
              path: "/about",
              data: { title: "About" },
              view: () => ({ type: "about", props: {} }),
            });
          },
        },
        recommendedPreset(),
      )
      .config({ site: { baseUrl: "https://example.com" } }),
  );
  const about = (await (await get(toPageDataPath("/about"))).json()) as { kind: string };
  expect(about.kind).toBe("view");
  expect(
    getSiteContext()
      .getPages()
      .map((page) => page.url),
  ).toEqual(["/"]);
  expect(getSiteContext().getPage("/about")).toBeUndefined();
  expect(getSiteContext().getPage("/")?.data.title).toBe("Home");
  expect(await (await get("/llms.txt")).text()).not.toContain("About of the source");
  const sitemap = await (await get("/sitemap.xml")).text();
  expect(sitemap.match(/<loc>[^<]*<\/loc>/g)).toEqual([
    "<loc>https://example.com/</loc>",
    "<loc>https://example.com/about</loc>",
  ]);
});

function countStarts(fails: number[] = []) {
  const starts: (string | undefined)[] = [];
  const site = createSite({ files: [note("index.md", "Home")] }).plugins(notesPlugin, {
    name: "test:starts",
    init() {
      starts.push(this.nitroPreset);
      if (fails.includes(starts.length)) throw new Error(`Start ${starts.length} fails.`);
    },
  });

  return { site, starts };
}

test("a site starts on its first request, and again after a start that failed or a runtime that was aborted", async () => {
  const { site, starts } = countStarts([1]);
  const get = serve(site);
  await expect(get("/")).rejects.toThrow("Start 1 fails.");
  expect((await get("/")).status).toBe(200);
  expect((await get("/")).status).toBe(200);
  expect(starts).toHaveLength(2);

  const ended = getSiteContext();
  getRuntime(ended).controller.abort();
  expect((await get("/")).status).toBe(200);
  expect(starts).toHaveLength(3);
  expect(getSiteContext()).not.toBe(ended);
  expect(getSiteContext().signal.aborted).toBe(false);
});

test("each handler starts the site with its own options, like its Nitro preset, so two handlers start it twice", async () => {
  const { site, starts } = countStarts();
  const request = () => new Request("http://localhost/");
  const first = createFetchHandler({ site, nitroPreset: "vercel" });
  await first(request());
  await createFetchHandler({ site, nitroPreset: "vercel" })(request());
  await createFetchHandler({ site, nitroPreset: "netlify" })(request());
  await first(request());
  expect(starts).toEqual(["vercel", "vercel", "netlify"]);
});

test("`serve()` gives its requests and its build one start of the site, which the build ends", async () => {
  const { site, starts } = countStarts();
  const get = serve(site);
  await get("/");
  const served = getSiteContext();
  await get.build();
  expect(starts).toHaveLength(1);
  expect(served.signal.aborted).toBe(true);
  await get("/");
  expect(starts).toHaveLength(2);
});

test("`revalidateLoader(key)` reads one source again, and neither it nor `invalidateLoader()` runs the startup hooks again", async () => {
  const reads = { a: 0, b: 0 };
  const hooks: string[] = [];
  const site = createSite({
    a: { files: () => (reads.a++, [note("a.md", "A")]) },
    b: { baseDir: "b", files: () => (reads.b++, [note("b.md", "B")]) },
  }).plugins(notesPlugin as never, {
    name: "loader",
    init: () => void hooks.push("init"),
    configure: () => void hooks.push("configure"),
    routes({ createApi }) {
      createApi({
        path: "/api/revalidate",
        POST: async () => (await this.revalidateLoader("a"), new Response(null, { status: 204 })),
      });
      createApi({
        path: "/api/invalidate",
        POST: () => (this.invalidateLoader(), new Response(null, { status: 204 })),
      });
      createApi({ path: "/api/pages", GET: () => Response.json(this.getPages().length) });
    },
  });
  const get = serve(site);
  expect(await (await get("/api/pages")).json()).toBe(2);
  const started = { ...reads };
  await get("/api/revalidate", { method: "POST" });
  expect(reads).toEqual({ a: started.a + 1, b: started.b });
  await get("/api/invalidate", { method: "POST" });
  await get("/api/pages");
  expect(reads).toEqual({ a: started.a + 2, b: started.b + 1 });
  expect(hooks).toEqual(["init", "configure"]);
});

test("a plugin reads each source as the site was given it, by its key, also one without a page", async () => {
  const kind = Symbol("kind");
  const empty = { files: () => [], [kind]: { route: "/empty" } };
  const notes = { baseDir: "notes", files: [note("a.md", "A")] };
  const read: unknown[] = [];
  const site = createSite({ empty, notes }).plugins(notesPlugin as never, {
    name: "kind",
    init() {
      read.push(this.getSources());
    },
    routes({ createApi }) {
      for (const [key, source] of this.getSources()) {
        const own = (source as { [kind]?: { route: string } })[kind];
        if (own) createApi({ path: own.route, GET: () => Response.json(key) });
      }
    },
  });
  const get = serve(site);
  expect(await (await get("/empty")).json()).toBe("empty");
  const sources = getSiteContext().getSources();
  expect([...sources]).toEqual([
    ["empty", empty],
    ["notes", notes],
  ]);
  expect(sources.get("empty")).toBe(empty);
  expect(read).toEqual([sources]);
  await serve(createSite(notes).plugins(notesPlugin))("/notes/a");
  expect([...getSiteContext().getSources()]).toEqual([[undefined, notes]]);
});

test("a `staleTime` function gives the `Cache-Control` of the content of no audience", async () => {
  const site = createSite({
    files: () => [note("index.md", "Home")],
    staleTime: ({ audience }: { audience?: string }) => (audience ? 0 : 60_000),
  }).plugins(notesPlugin);
  expect((await serve(site)("/")).headers.get("Cache-Control")).toBe("public, s-maxage=60");
});

test("a file name with `%`, `?`, `#` or a letter outside ASCII is a page at its encoded URL, which its links have", async () => {
  const get = serve(
    createSite({
      files: [
        note("c#.md", "C Sharp"),
        note("why?.md", "Why"),
        note("100%.md", "Percent"),
        note("über.md", "Über"),
      ],
    }).plugins(notesPlugin),
  );

  for (const [path, title] of [
    ["/c%23", "C Sharp"],
    ["/why%3F", "Why"],
    ["/100%25", "Percent"],
    ["/%C3%BCber", "Über"],
  ]) {
    const response = await get(path!);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(title);
  }

  // The URL of a page keeps the characters that a link would read as an escape, a query or a hash escaped.
  const urls = ["/100%25", "/c%23", "/why%3F", "/über"];
  expect(
    getSiteContext()
      .getPages()
      .map((page) => page.url)
      .sort(),
  ).toEqual(urls);
  const site = await (await get(toSiteDataPath("en"))).text();
  for (const url of urls) {
    expect(site).toContain(`"url":"${url}"`);
    expect(((await (await get(toPageDataPath(url))).json()) as PageContent).url).toBe(url);
  }
});
