import { expect, test, vi } from "vitest";
import { createSSRApp, defineComponent, h, onErrorCaptured } from "vue";
import { getSiteContext, type Context } from "../../src/site/context";
import { VueshoError } from "../../src/site/error";
import { defineI18n } from "../../src/i18n/index";
import type { AppShape, PageEnv, Plugin } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import { recommendedPreset } from "../../src/plugins/preset";
import { sitemapPlugin } from "../../src/plugins/sitemap";
import { toSiteDataPath, toPageDataPath, type SiteData } from "../../src/pages/app-data";
import type { PageContent, PageData, SiteConfig, SourceFile } from "../../src/site/types";
import type { CustomPageInput } from "../../src/routes/routes";
import { renderApp } from "../../src/server/render";
import { serializeLayoutProps } from "../../src/pages/serialize";
import { collectionFrom, collectionOf, filesOf } from "../collection";
import { createClientBuild, serve, createFetchHandler } from "@vuesho/testing/serve";
import {
  collection,
  contextOf,
  indexedPages,
  note,
  noteFiles,
  notes,
  notesPlugin,
  payloadOf,
  serveWithTheme,
} from "../sites";

declare module "../../src/site/types" {
  interface PageData {
    words?: number;
    author?: string;
    reviewer?: string;
  }
}

const app = createSite(collection.toSource())
  .plugins(
    {
      name: "test",
      routes({ createApi }) {
        createApi({
          path: "/data/[id]/info.json",
          render: "static",
          staticParams: [{ id: "a" }, { id: "b" }],
          GET: (_request, { params }) => Response.json(params),
        });
      },
      transformPage: (_data, { page: current }) => ({ words: current?.path.length }),
      head: () => [
        { tag: "meta", attrs: { name: "description", content: "from the plugin" } },
        { tag: "meta", attrs: { name: "robots", content: "noindex" } },
      ],
      layoutProps: () => ({
        nav: { title: "From the plugin" },
        links: [{ text: "Blog", url: "/blog" }],
      }),
    },
    recommendedPreset(),
  )
  .config({
    site: { name: "Docs", baseUrl: "https://example.com" },
    head: [{ tag: "meta", attrs: { name: "robots", content: "all" } }],
    ui: { layoutProps: { links: [{ text: "Home", url: "/" }] } },
  });

const get = serveWithTheme(app);

const install: PageContent = {
  url: "/guide/install",
  build: "/assets/entry.js",
  kind: "content",
  params: {},
  data: { title: "Install", description: "How to install" },
  pageData: {
    title: "Install",
    description: "How to install",
    words: 17,
    markdownUrl: "/guide/install.md",
  },
  toc: [{ title: "Intro", url: "#intro", depth: 2 }],
  body: {
    module: "/assets/content/guide/install.mdx?collection=docs.js",
    file: "content/guide/install.mdx?collection=docs",
  },
  head: [
    // The `head` of the theme comes first, under the others, as the theme writes it.
    { tag: "script", content: "theme()" },
    { tag: "html", attrs: { lang: "en", dir: "ltr" } },
    { tag: "title", content: "Install | Docs" },
    { tag: "meta", attrs: { name: "description", content: "from the plugin" } },
    { tag: "link", attrs: { rel: "alternate", type: "text/markdown", href: "/guide/install.md" } },
    { tag: "meta", attrs: { property: "og:title", content: "Install" } },
    { tag: "meta", attrs: { property: "og:description", content: "How to install" } },
    { tag: "meta", attrs: { property: "og:site_name", content: "Docs" } },
    { tag: "link", attrs: { rel: "canonical", href: "https://example.com/guide/install" } },
    { tag: "meta", attrs: { property: "og:url", content: "https://example.com/guide/install" } },
    // The site's own robots tag, at the place of the plugin's, which comes before the preset's.
    { tag: "meta", attrs: { name: "robots", content: "all" } },
    {
      tag: "link",
      attrs: { rel: "alternate", type: "application/rss+xml", title: "Docs", href: "/rss.xml" },
    },
  ],
};

test("a page of a collection whose module the browser build lacks fails, naming its file", async () => {
  const get = serve(createSite(collection.toSource()), {
    assets: { ...createClientBuild(), getModuleFiles: async () => undefined },
  });
  const response = get("/guide/install");
  await expect(response).rejects.toThrow(
    'The browser build has no module for the page "content/guide/install.mdx?collection=docs": build the app and the server together.',
  );
});

test("a module body of any plugin gets its URL from the browser build", async () => {
  const site = createSite(collection.toSource()).plugins({
    name: "acme:modules",
    getPageBody: () => ({ file: "src/Acme.vue", load: async () => ({ default: {} }) }),
  });
  const html = await (await serve(site, { assets: createClientBuild() })("/guide/install")).text();
  expect(html).toContain('<link rel="modulepreload" href="/assets/src/Acme.vue.js">');
  expect(payloadOf(html).loaded[toPageDataPath("/guide/install")]).toMatchObject({
    body: { module: "/assets/src/Acme.vue.js", file: "src/Acme.vue" },
  });

  const lacking = serve(site, {
    assets: {
      ...createClientBuild(),
      getModuleFiles: async (module) =>
        module === "src/Acme.vue" ? undefined : createClientBuild().getModuleFiles(module),
    },
  });
  await expect(lacking("/guide/install")).rejects.toThrow(
    'The browser build has no module for the page "src/Acme.vue": build the app and the server together.',
  );
});

test("the frontmatter fields of the plugins are validated in the pages of every source, which take their output", async () => {
  // A field whose schema turns a list into a count.
  const count = {
    "~standard": {
      version: 1 as const,
      vendor: "test",
      validate: (value: unknown) =>
        Array.isArray(value)
          ? { value: value.length }
          : { issues: [{ message: "expected a list" }] },
    },
  };
  const plugin = { name: "counter", frontmatter: { tags: count } };
  const page = (tags: unknown) => ({
    type: "page" as const,
    path: "index.md",
    absolutePath: "/content/index.md",
    data: { title: "Home", tags },
  });
  // A static source, and a dynamic one, which give their pages without `validateFrontmatter()`.
  for (const source of [{ files: [page(["a", "b"])] }, { files: async () => [page(["a", "b"])] }]) {
    const site = serve(createSite(source).plugins(plugin));
    await site("/");
    expect((await site.context()).getPage("/")?.data).toMatchObject({ tags: 2 });
  }
  await expect(serve(createSite({ files: [page("a")] }).plugins(plugin))("/")).rejects.toThrow(
    "/content/index.md doesn't match the frontmatter fields of the plugins:\n  - tags: expected a list",
  );
});

test("renders a content page with its head and payload", async () => {
  const response = await get("/guide/install");
  const html = await response.text();

  expect(response.status).toBe(200);
  expect(html).toContain("<title>Install | Docs</title>");
  expect(html).toContain('<link rel="canonical" href="https://example.com/guide/install">');
  expect(html).toContain('<link rel="stylesheet" href="/assets/style.css">');
  expect(html).toContain("<script>theme()</script>");
  expect(html).toContain(
    '<link rel="modulepreload" href="/assets/content/guide/install.mdx?collection=docs.js">',
  );
  expect(html).toContain('<html lang="en" dir="ltr">');
  expect(html).toContain('<meta property="og:title" content="Install">');
  expect(html).toContain('<div id="app"><h1>Install</h1></div>');

  // What the app loaded comes with the page, except shared data, which the browser fetches once and the page
  // preloads. The payload names the language of the document by its key, while `<html lang>` has its language tag.
  expect(payloadOf(html)).toEqual({
    lang: "en",
    loaded: { "/_vuesho/pages/guide/install.json": install },
    shared: ["/_vuesho/site/en.json"],
    missing: [],
  });
  expect(html).toContain(
    '<link rel="preload" href="/_vuesho/site/en.json" as="fetch" crossorigin="anonymous">',
  );
});

test("a server without the browser build serves its routes, and its pages link no file", async () => {
  const handler = createFetchHandler({
    site: createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).plugins({
      name: "status",
      routes({ createApi }) {
        createApi({ path: "/api/status", GET: () => Response.json({ ok: true }) });
      },
    }),
    render: async () => ({ html: "<h1>Home</h1>" }),
  });

  const status = await handler(new Request("http://localhost/api/status"));
  expect(await status.json()).toEqual({ ok: true });
  const html = await (await handler(new Request("http://localhost/"))).text();
  expect(html).toContain("<h1>Home</h1>");
  expect(html).not.toContain('<script type="module"');
  expect(html).not.toContain('rel="modulepreload"');
});

test("a server of the same site with other custom pages has them, like after an edit of a page", async () => {
  const site = createSite(collection.toSource());
  const titleAt = async (path: string, pages: CustomPageInput[]) => {
    const handler = createFetchHandler({ site, assets: createClientBuild(), pages });
    const response = await handler(new Request(`http://localhost${toPageDataPath(path)}`));
    return response.ok ? ((await response.json()) as PageContent).pageData.title : response.status;
  };
  const page = (title: string): CustomPageInput => ({
    file: "src/pages/new.vue",
    path: "/new",
    options: () => ({ data: { title } }),
  });
  expect(await titleAt("/new", [])).toBe(404);
  expect(await titleAt("/new", [page("New")])).toBe("New");
  expect(await titleAt("/new", [page("Edited")])).toBe("Edited");
});

test("merges options: the site's own win, then plugins in order, then the defaults", async () => {
  const html = await (await get("/guide/install")).text();
  expect(html).toContain('<meta name="robots" content="all">');
  expect(html).toContain('<meta name="description" content="from the plugin">');
  expect(html).not.toContain('<meta name="description" content="How to install"');

  const site: SiteData = await (await get(toSiteDataPath("en"))).json();
  expect(site.layoutProps).toEqual({
    nav: { title: "From the plugin", url: "/" },
    links: [
      { text: "Home", url: "/" },
      { text: "Blog", url: "/blog" },
    ],
  });
});

test("serves the content of a page for navigation in the browser", async () => {
  expect(await (await get("/_vuesho/pages/guide/install.json")).json()).toEqual(install);
  expect((await (await get("/_vuesho/pages/index.json")).json()).url).toBe("/");
  expect((await get("/_vuesho/pages/nope.json")).status).toBe(404);
});

test("a link of a page to a file leads to the page of the file, in the language of the page", async () => {
  const files = filesOf({
    "index.md": { title: "Home" },
    "guide/install.md": { title: "Install" },
    "guide/install.cn.md": { title: "安装" },
    "guide/use.md": { title: "Use" },
  });
  // The module lists the links written `./use.md#setup`, `../index.md` and `./missing.md` by the paths of their
  // files from the root of the project, with their hashes.
  const links = ["content/guide/use.md#setup", "content/index.md", "content/guide/missing.md"];
  for (const key of ["./guide/install.md", "./guide/install.cn.md"]) {
    const load = files.pages.load[key]!;
    files.pages.load[key] = async () => ({ ...(await load()), links });
  }
  const i18n = defineI18n({
    languages: ["en", "cn"],
    defaultLanguage: "en",
    hideLocale: "default-locale",
  });
  const site = serveWithTheme(createSite(collectionFrom(files).toSource(), { i18n }));
  const en: PageContent = await (await site("/_vuesho/pages/guide/install.json")).json();
  // A link to no page is left out of the map, so it stays as written.
  expect(en.kind === "content" && en.links).toEqual({
    "content/guide/use.md#setup": "/guide/use#setup",
    "content/index.md": "/",
  });
  const cn: PageContent = await (await site("/_vuesho/pages/cn/guide/install.json")).json();
  expect(cn.kind === "content" && cn.links).toEqual({
    "content/guide/use.md#setup": "/cn/guide/use#setup",
    "content/index.md": "/cn",
  });
  const home: PageContent = await (await site("/_vuesho/pages/index.json")).json();
  expect(home).not.toHaveProperty("links");
});

test("a link to a file of another source leads to its page, whatever the folders of their sources are", async () => {
  const docs = { ...filesOf({ "guide.md": { title: "Guide" } }), dir: "content/docs" };
  const blog = { ...filesOf({ "post.md": { title: "Post" } }), dir: "content/blog" };
  // This stands for `../blog/post.md#end`, written in `content/docs/guide.md`.
  const load = docs.pages.load["./guide.md"]!;
  docs.pages.load["./guide.md"] = async () => ({
    ...(await load()),
    links: ["content/blog/post.md#end"],
  });
  const site = serveWithTheme(
    createSite({
      docs: collectionFrom(docs).toSource({ baseDir: "docs" }),
      // The blog sits in a folder of the site other than the folder of its files.
      blog: collectionFrom(blog).toSource({ baseDir: "articles" }),
    }),
  );
  const guide: PageContent = await (await site("/_vuesho/pages/docs/guide.json")).json();
  expect(guide.kind === "content" && guide.links).toEqual({
    "content/blog/post.md#end": "/articles/post#end",
  });
});

test("a field of the data of a page with a symbol key stays on the server", async () => {
  const secret = Symbol.for("test:secret");
  const site = serveWithTheme(
    createSite({
      files: [
        {
          type: "page",
          path: "index.md",
          // Only the server reads a field under a symbol key.
          data: { title: "Home", [secret]: { source: "# Home", read: () => "text" } },
        },
      ],
    }),
  );
  const content: PageContent = await (await site(toPageDataPath("/"))).json();
  expect(content.kind === "content" && content.data).toEqual({ title: "Home" });
  const ctx = getSiteContext();
  expect(Reflect.get(ctx.getPage("/")!.data, secret)).toMatchObject({ source: "# Home" });
});

test("responds with 404 for a URL without a page", async () => {
  const response = await get("/missing");
  expect(response.status).toBe(404);
  const html = await response.text();
  expect(html).toContain('<div id="app"><h1>Page Not Found</h1></div>');
  expect(payloadOf(html)).toMatchObject({
    lang: "en",
    shared: ["/_vuesho/site/en.json"],
    missing: ["/_vuesho/pages/missing.json"],
    fallback: "not-found",
  });
  expect(html).not.toContain('rel="canonical"');
  expect(html).not.toContain('property="og:url"');
  expect(html).toContain("<title>Page Not Found | Docs</title>");
  const { head = [] } = (await (await get(toPageDataPath("/404"))).json()) as PageContent;
  expect(
    head.filter((tag) => tag.attrs?.rel === "canonical" || tag.attrs?.property === "og:url"),
  ).toEqual([]);
  expect(payloadOf(html).loaded).toEqual({
    "/_vuesho/pages/404.json": {
      url: "/404",
      build: "/assets/entry.js",
      kind: "not-found",
      pageData: { title: "Page Not Found", noindex: true },
      head: expect.arrayContaining([
        { tag: "title", content: "Page Not Found | Docs" },
        { tag: "meta", attrs: { name: "robots", content: "all" } },
      ]),
    },
  });
  expect((await get("/404")).status).toBe(404);
});

test("serves the default plugins", async () => {
  const sitemap = await (await get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://example.com/guide/install</loc>");
  // A custom page without params is generated at build time, so the sitemap lists it too.
  expect(sitemap).toContain("<loc>https://example.com/about</loc>");

  const robots = await (await get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://example.com/sitemap.xml");

  const llms = await (await get("/llms.txt")).text();
  expect(llms).toBe(
    [
      "# Docs",
      "",
      "- [Home](https://example.com/index.md)",
      "- Guide",
      "  - [Install](https://example.com/guide/install.md): How to install",
    ].join("\n"),
  );

  const markdown = await get("/guide/install.md");
  expect(markdown.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(await markdown.text()).toBe(
    "# Install\n\nHow to install\n\n## Intro [#intro]\n\nText of guide/install.mdx\n",
  );
  expect(await (await get("/index.md")).text()).toBe(
    "# Home\n\n## Intro [#intro]\n\nText of index.mdx\n",
  );
  expect((await get("/missing.md")).status).toBe(404);
  expect(await (await get("/llms-full.txt")).text()).toBe(
    [
      "# Home\n\n## Intro [#intro]\n\nText of index.mdx",
      "# Install\n\nHow to install\n\n## Intro [#intro]\n\nText of guide/install.mdx",
    ].join("\n\n"),
  );
});

test("a page without a title is named by its last slug, and one named like the site has the name once", async () => {
  const site = serveWithTheme(
    createSite({
      files: [
        { type: "page", path: "guide/untitled.md", data: {} } as SourceFile<{
          pageData: { title?: string };
          metaData: {};
        }>,
        { type: "page", path: "docs.md", data: { title: "Docs" } },
      ],
    }).config({ site: { name: "Docs" } }),
  );
  const untitled: PageContent = await (await site(toPageDataPath("/guide/untitled"))).json();
  expect(untitled.pageData.title).toBe("untitled");
  expect(await (await site("/guide/untitled")).text()).toContain("<title>untitled | Docs</title>");
  expect(await (await site("/docs")).text()).toContain("<title>Docs</title>");
});

test("the plugins of the recommended preset leave out the pages their filter rejects", async () => {
  // One filter for every plugin, which receives a content page or a page of a route.
  const filter = ({ page }: PageEnv) => page?.path !== "guide/install.mdx";
  const filtered = serveWithTheme(
    createSite(collection.toSource())
      .plugins(recommendedPreset({ sitemap: { filter }, llms: { filter }, search: { filter } }))
      .config({ site: { baseUrl: "https://example.com" } }),
  );

  const sitemap = await (await filtered("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://example.com/</loc>");
  expect(sitemap).not.toContain("/guide/install");
  expect(await indexedPages(await filtered("/_vuesho/search/en.json"))).toEqual(["/"]);
  expect(await (await filtered("/llms.txt")).text()).not.toContain("Install");
  expect(await (await filtered("/llms-full.txt")).text()).not.toContain("Install");
  expect((await filtered("/guide/install.md")).status).toBe(404);
  const content: PageContent = await (await filtered(toPageDataPath("/guide/install"))).json();
  expect(content.pageData.markdownUrl).toBeUndefined();
  expect((await filtered("/guide/install")).status).toBe(200);
});

test("the build generates the paths the site lists", async () => {
  expect((await get.build()).paths).toEqual([
    "/",
    "/guide/install",
    "/about",
    "/_vuesho/site/en.json",
    "/_vuesho/pages/index.json",
    "/_vuesho/pages/guide/install.json",
    "/_vuesho/pages/about.json",
    "/_vuesho/pages/404.json",
    "/data/a/info.json",
    "/data/b/info.json",
    "/sitemap.xml",
    "/robots.txt",
    "/llms.txt",
    "/llms-full.txt",
    "/rss.xml",
    "/_vuesho/search/en.json",
    "/index.md",
    "/guide/install.md",
    "/404.html",
  ]);
});

test("lists a large site, each path once", async () => {
  const files = Array.from({ length: 400 }, (_, i) => [
    `a-long-folder-name/a-page-with-a-long-name-${i}.mdx`,
    { title: `Page ${i}` },
  ]);
  const large = serveWithTheme(createSite(collectionOf(Object.fromEntries(files)).toSource()));
  const { paths } = await large.build();

  expect(paths).toContain("/a-long-folder-name/a-page-with-a-long-name-399");
  expect(paths).toContain("/_vuesho/pages/a-long-folder-name/a-page-with-a-long-name-399.json");
  expect(new Set(paths).size).toBe(paths.length);
});

test("adds the base path to a path of the site, the same on the server and in the app", async () => {
  const ctx = await contextOf(createSite(collection.toSource()), { base: "/docs/" });
  expect(ctx.addBasePath("/api/my feedback")).toBe("/docs/api/my%20feedback");
  expect(ctx.addBasePath("/guide/my page?q=a b#Intro")).toBe("/docs/guide/my%20page?q=a b#Intro");
  expect(ctx.addBasePath("/")).toBe("/docs/");
  expect(ctx.addBasePath("https://example.com/a")).toBe("https://example.com/a");
  expect(ctx.addBasePath("//cdn.example.com/a.js")).toBe("//cdn.example.com/a.js");
  expect(ctx.addBasePath("#intro")).toBe("#intro");
  expect(ctx.addBasePath("guide")).toBe("guide");
});

test("two plugins of one name both run, as in Vite, and the later one's value wins", async () => {
  const props = (value: string): Plugin => ({
    name: "a",
    rootProps: () => ({ search: { links: [[value, "/"]] } }),
  });
  const ctx = await contextOf(createSite(collection.toSource()).plugins(props("1"), props("2")));
  expect(await ctx.getRootProps({ lang: "en" })).toMatchObject({ search: { links: [["2", "/"]] } });
  // The sitemap of the preset and one listed after it: the later one's routes win.
  const preset = serveWithTheme(
    createSite(collection.toSource()).plugins(recommendedPreset(), sitemapPlugin()),
  );
  expect((await preset("/")).status).toBe(200);
});

test("renders the pages of a custom source through content hooks", async () => {
  const custom = serveWithTheme(
    createSite({ files: noteFiles() })
      .plugins(notesPlugin, recommendedPreset())
      .config({ site: { baseUrl: "https://example.com" } }),
  );
  const content: PageContent = {
    url: "/first",
    build: "/assets/entry.js",
    kind: "content",
    params: {},
    data: notes["first.md"]!,
    // The page data has the date of `getPageLastModified` for the layout, and a Markdown URL since `getPageText` gives
    // text.
    pageData: {
      title: "First",
      lastModified: "2026-01-02T00:00:00.000Z",
      markdownUrl: "/first.md",
    },
    toc: [{ title: "Top", url: "#top", depth: 2 }],
    body: { html: "<p>The <b>first</b> note</p>" },
    head: [
      { tag: "script", content: "theme()" },
      { tag: "html", attrs: { lang: "en", dir: "ltr" } },
      { tag: "title", content: "First" },
      { tag: "link", attrs: { rel: "alternate", type: "text/markdown", href: "/first.md" } },
      { tag: "meta", attrs: { property: "og:title", content: "First" } },
      { tag: "link", attrs: { rel: "canonical", href: "https://example.com/first" } },
      { tag: "meta", attrs: { property: "og:url", content: "https://example.com/first" } },
      // A site without a name names its feed by its host.
      {
        tag: "link",
        attrs: {
          rel: "alternate",
          type: "application/rss+xml",
          title: "example.com",
          href: "/rss.xml",
        },
      },
    ],
  };

  expect(payloadOf(await (await custom("/first")).text()).loaded).toEqual({
    "/_vuesho/pages/first.json": content,
  });
  expect(await (await custom("/_vuesho/pages/first.json")).json()).toEqual(content);

  expect((await custom.build()).paths).toEqual(
    expect.arrayContaining([
      "/",
      "/first",
      "/_vuesho/pages/index.json",
      "/_vuesho/pages/first.json",
    ]),
  );
  expect(await (await custom("/llms-full.txt")).text()).toContain("# First\n\nThe first note");
  expect(await (await custom("/first.md")).text()).toBe("# First\n\nThe first note\n");
  expect(await (await custom("/sitemap.xml")).text()).toContain(
    "<loc>https://example.com/first</loc><lastmod>2026-01-02T00:00:00.000Z</lastmod>",
  );
});

test("dates a Markdown page by the last commit of its file, with `lastModified: true`", async () => {
  const files = filesOf(
    { "index.mdx": { title: "Home" }, "undated.mdx": { title: "Undated" } },
    // The Vite plugin read these dates from git, and a file without a commit has none.
    { "./index.mdx": "2026-03-04T00:00:00.000Z" },
  );
  const docs = await collectionFrom(files);
  // The data holds the frontmatter and the date. The compiled module is under a symbol key, which JSON leaves out.
  const [index, undated] = docs.toSource().files.map((file) => ({ ...file.data }));
  expect(JSON.parse(JSON.stringify(index))).toEqual({
    title: "Home",
    lastModified: "2026-03-04T00:00:00.000Z",
  });
  expect(Object.keys(undated!)).toEqual(["title", "lastModified"]);

  const dated = serveWithTheme(
    createSite(docs.toSource())
      .plugins(recommendedPreset())
      .config({ site: { baseUrl: "https://example.com" } }),
  );
  const content: PageContent = await (await dated("/_vuesho/pages/index.json")).json();
  expect(content.pageData.lastModified).toBe("2026-03-04T00:00:00.000Z");
  // The frontmatter arrives as JSON, without the compiled module, so a date is a string.
  expect("data" in content && content.data).toEqual({
    title: "Home",
    lastModified: "2026-03-04T00:00:00.000Z",
  });
  expect(await (await dated("/sitemap.xml")).text()).toContain(
    "<lastmod>2026-03-04T00:00:00.000Z</lastmod>",
  );
  const page: PageContent = await (await dated("/_vuesho/pages/undated.json")).json();
  expect(page.pageData.lastModified).toBeUndefined();
});

test("a page without a body has its data, and the component of its type renders it", async () => {
  const cards = serveWithTheme(createSite({ files: noteFiles() }));
  const content: PageContent = await (await cards("/_vuesho/pages/first.json")).json();
  expect(content).toMatchObject({ kind: "content", data: notes["first.md"] });
  expect("body" in content).toBe(false);
});

test("reads a dynamic source on the server, and again when invalidated", async () => {
  const files = noteFiles();
  const dynamic = serveWithTheme(
    createSite({ files: () => files }).plugins(notesPlugin, recommendedPreset()),
  );

  expect((await dynamic("/first")).status).toBe(200);
  expect((await dynamic("/second")).status).toBe(404);

  // The pages of a dynamic source render on demand, so the build generates none, and the routes that list them follow.
  expect(getSiteContext().getContentRender()).toBe("dynamic");
  expect((await dynamic.build()).paths).toEqual([
    // The custom page reads no content.
    "/about",
    "/_vuesho/pages/about.json",
    "/_vuesho/pages/404.json",
    "/robots.txt",
    "/404.html",
  ]);

  files.push({ type: "page", path: "second.md", data: { title: "Second", html: "<p>2</p>" } });
  await getSiteContext().invalidateLoader();
  expect((await dynamic("/second")).status).toBe(200);
  expect((await dynamic("/_vuesho/pages/second.json")).status).toBe(200);
});

test("keeps sources apart by key", async () => {
  const mixed = serveWithTheme(
    createSite({
      docs: collection.toSource({ baseDir: "docs" }),
      notes: { baseDir: "notes", files: () => noteFiles() },
    }).plugins(notesPlugin),
  );
  await mixed("/");
  const ctx = getSiteContext();

  expect(ctx.getPage("/docs/guide/install")?.type).toBe("docs");
  expect(ctx.getPage("/notes/first")?.type).toBe("notes");
  expect(ctx.getContentRender("docs")).toBe("static");
  expect(ctx.getContentRender("notes")).toBe("dynamic");

  const { paths } = await mixed.build();
  expect(paths).toContain("/docs/guide/install");
  expect(paths).not.toContain("/notes/first");
});

test("has a sitemap with `site.baseUrl` only, and the build says how to get one", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const relative = serveWithTheme(createSite(collection.toSource()).plugins(recommendedPreset()));
  // A sitemap lists full URLs.
  expect((await relative("/sitemap.xml")).status).toBe(404);
  expect(await (await relative("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
  expect((await relative.build()).paths).not.toContain("/sitemap.xml");
  expect((await relative("/rss.xml")).status).toBe(404);
  expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
    expect.stringContaining("No /sitemap.xml: a sitemap lists full URLs"),
    expect.stringContaining("No /rss.xml: an RSS feed lists full URLs"),
  ]);
  warn.mockRestore();

  expect(await (await get("/robots.txt")).text()).toContain(
    "Sitemap: https://example.com/sitemap.xml",
  );
});

test("runs build hooks once, and writes the files they emit", async () => {
  let runs = 0;
  const built = serveWithTheme(
    createSite(collection.toSource()).plugins(
      {
        name: "build",
        async build({ files, emitFile }) {
          runs++;
          const home = files.find((file) => file.path === "/");
          await emitFile("report.json", JSON.stringify({ files: files.length, home: home?.file }));
        },
      },
      recommendedPreset(),
    ),
  );

  const { paths, files } = await built.build();
  expect(paths).toContain("/report.json");
  expect(runs).toBe(1);
  expect(JSON.parse(String(files.get("/report.json")))).toEqual({ files: 15, home: "index.html" });
  // A running server never runs the build hooks, so it has no such file.
  expect((await built("/report.json")).status).toBe(404);
});

test("writes a page as Nitro names it, and warns about a file whose type its path doesn't name", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const site = createSite(collection.toSource()).plugins({
    name: "feed",
    routes({ createApi }) {
      createApi({
        path: "/feed",
        render: "static",
        GET: () => new Response("<rss/>", { headers: { "Content-Type": "application/xml" } }),
      });
      // A page is named by its type, whatever its path.
      createApi({
        path: "/releases/1.0",
        render: "static",
        GET: () => new Response("<p>1.0</p>", { headers: { "Content-Type": "text/html" } }),
      });
    },
  });
  const get = serve(site);
  const files = async (subfolderIndex?: boolean) => [
    ...(await get.build({ subfolderIndex })).files.keys(),
  ];
  expect(await files()).toEqual(
    expect.arrayContaining([
      "/index.html",
      "/guide/install/index.html",
      "/releases/1.0/index.html",
      "/feed",
    ]),
  );
  expect(await files(false)).toEqual(
    expect.arrayContaining(["/index.html", "/guide/install.html"]),
  );
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining(
      '"/feed" responds with "application/xml" and its path has no extension',
    ),
  );
  warn.mockRestore();
});

test("adds the loader options of plugins", async () => {
  const url = (slugs: string[]) => `/x/${slugs.join("/")}`;
  const inputs: unknown[] = [];
  const options = (...plugins: Plugin[]) =>
    contextOf(createSite(collection.toSource(), { url }).plugins(...plugins));
  const ctx = await options(
    {
      name: "a",
      configureLoader: (input) => (inputs.push(input), { url: () => "/a", pageTree: {} }),
    },
    { name: "b", configureLoader: (input) => (inputs.push(input), undefined) },
  );
  expect(Object.isFrozen(inputs[0])).toBe(true);
  expect(inputs[0]).toEqual({ url });
  // A plugin receives the options of the plugins before it, where the site's own options win.
  expect(inputs[1]).toEqual({ url, pageTree: {} });
  expect(ctx.getPages().map((page) => page.url)).toContain("/x/guide/install");
  // A later plugin's option wins.
  const slugsOf = (name: string): Plugin => ({
    name,
    configureLoader: () => ({
      slugs: ({ path }: { path: string }) => [name, ...path.replace(/\.\w+$/, "").split("/")],
    }),
  });
  const later = await options(slugsOf("a"), slugsOf("b"));
  expect(later.getPages().map((page) => page.url)).toContain("/x/b/guide/install");
});

test("the context has the texts of each language, typed by the keys of the UI and of the plugins", async () => {
  const texts: Plugin<AppShape, { translations: "Was this helpful?" }> = {
    name: "texts",
    translations: { ja: { "Was this helpful?": "役に立ちましたか？" } },
  };
  const ctx = await contextOf(
    createSite(collection.toSource())
      .plugins(texts)
      .config({
        ui: {
          translations: {
            "Was this helpful?": "Helpful?",
            "Search(search trigger)": "Find",
          },
        },
      }),
  );
  expect(ctx.translations).toEqual({
    en: { "Was this helpful?": "Helpful?", "Search(search trigger)": "Find" },
  });
});

test("generates the not found page for static hosts", async () => {
  // On a server, the path has no page, like any other.
  expect((await get("/404.html")).status).toBe(404);
  // The build writes what the server answers there, which is the file a static host serves.
  const response = await get.prerenderer("/404.html");
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toBe(await (await get("/404.html")).text());
  expect(html).toContain('<div id="app"><h1>Page Not Found</h1></div>');
  expect(payloadOf(html)).toMatchObject({
    missing: ["/_vuesho/pages/404.html.json"],
    fallback: "not-found",
  });
  // The file is served at every URL without a page, so it names none as the canonical one.
  expect(html).not.toContain('rel="canonical"');
});

test("tells the app when a URL has no page, so it starts on the not found page", async () => {
  const seen: [string, boolean][] = [];
  const handler = createFetchHandler({
    site: app,
    assets: createClientBuild(),
    async render({ path, fallback }) {
      seen.push([path, fallback === "not-found"]);
      return { html: fallback === "not-found" ? "not found" : "page" };
    },
  });
  // The file of static hosts is served at any URL, so it renders as not found, whatever page its own path has.
  expect(await (await handler(new Request("http://localhost/404.html"))).text()).toContain(
    "not found",
  );
  await handler(new Request("http://localhost/anything"));
  await handler(new Request("http://localhost/guide/install"));
  expect(seen).toEqual([
    ["/404.html", true],
    ["/anything", true],
    ["/guide/install", false],
  ]);
});

test("a page that fails to render fails its response, naming the page", async () => {
  const handler = createFetchHandler({
    site: app,
    assets: createClientBuild(),
    render: () => Promise.reject(new Error("Expected component `Missing` to be defined")),
  });
  await expect(handler(new Request("http://localhost/guide/install"))).rejects.toThrow(
    'The page "/guide/install" failed to render: Expected component `Missing` to be defined',
  );
  const located = createFetchHandler({
    site: app,
    assets: createClientBuild(),
    render: () =>
      Promise.reject(new VueshoError("An expression fails", { file: "content/a.md", line: 3 })),
  });
  await expect(located(new Request("http://localhost/guide/install"))).rejects.toThrow(
    /^\[Vuesho\] The page "\/guide\/install" failed to render: content\/a\.md:3: An expression fails$/,
  );
});

test("an error no component handles fails the render", async () => {
  const Broken = defineComponent({
    setup: () => () => {
      throw new Error("broken");
    },
  });
  const seen: unknown[] = [];
  const app = createSSRApp({ render: () => h("main", [h(Broken)]) });
  app.config.errorHandler = (error) => void seen.push(error);
  await expect(renderApp(app)).rejects.toThrow("broken");
  expect(seen).toHaveLength(1);

  // An error in an async setup fails the render too, though Vue's renderer would leave it out.
  const Async = defineComponent({
    async setup() {
      throw new Error("async");
    },
  });
  await expect(renderApp(createSSRApp({ render: () => h(Async) }))).rejects.toThrow("async");

  const Boundary = defineComponent({
    setup(_, { slots }) {
      onErrorCaptured(() => false);
      return () => slots.default?.();
    },
  });
  const handled = createSSRApp({ render: () => h(Boundary, null, () => h(Broken)) });
  expect((await renderApp(handled)).html).toContain("<!---->");
});

test("a later plugin's field of the page data wins, and any field can change", async () => {
  const seen: PageData[] = [];
  const pageData = async (...plugins: Plugin[]) => {
    const site = serveWithTheme(
      createSite(collection.toSource())
        .plugins(...plugins, recommendedPreset())
        .config({ site: { git: { user: "acme", repo: "docs" } } }),
    );
    const content: PageContent = await (await site("/_vuesho/pages/guide/install.json")).json();
    return content.pageData;
  };

  const changed = await pageData(
    {
      name: "first",
      transformPage(data, { path }) {
        if (path !== "/guide/install") return;
        seen.push(data);
        expect(Object.isFrozen(data)).toBe(true);
        return { title: "From the plugin", author: "first" };
      },
    },
    {
      name: "second",
      transformPage: (data, { path }) =>
        path === "/guide/install"
          ? (seen.push(data), { reviewer: "second", description: "Changed" })
          : undefined,
    },
    { name: "third", transformPage: () => ({ githubUrl: undefined }) },
  );
  expect(changed).toEqual({
    title: "From the plugin",
    description: "Changed",
    author: "first",
    reviewer: "second",
    // Set by the plugin of `llms.txt`.
    markdownUrl: "/guide/install.md",
  });
  expect(seen[0]).toEqual({
    title: "Install",
    description: "How to install",
    githubUrl: "https://github.com/acme/docs/blob/main/content/guide/install.mdx",
  });
  // A plugin receives the data that the plugins before it changed.
  expect(seen[1]).toEqual({ ...seen[0], title: "From the plugin", author: "first" });

  // A later plugin's field wins.
  expect(
    await pageData(
      { name: "first", transformPage: () => ({ author: "first" }) },
      { name: "second", transformPage: () => ({ author: "second" }) },
    ),
  ).toMatchObject({ author: "second" });
  // A plugin adds to a list, like the data routes of the page, from the data it receives.
  const addRoute = (name: string): Plugin => ({
    name,
    transformPage: (data) => ({ dataRoutes: [...(data.dataRoutes ?? []), `/api/${name}.json`] }),
  });
  expect(await pageData(addRoute("a"), addRoute("b"))).toMatchObject({
    dataRoutes: ["/api/a.json", "/api/b.json"],
  });
});

test("a page with `noindex` is kept out of search engines, the sitemap, `llms.txt` and the search", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource())
      .plugins(
        {
          name: "internal",
          transformPage: (_data, { path }) =>
            path === "/guide/install" ? { noindex: true } : undefined,
          routes({ createView }) {
            createView({
              path: "/hidden",
              data: { noindex: true },
              view: () => ({ type: "hidden", props: {} }),
            });
          },
        },
        recommendedPreset(),
      )
      .config({ site: { baseUrl: "https://example.com" } }),
  );
  const robots = '<meta name="robots" content="noindex">';
  expect(await (await site("/guide/install")).text()).toContain(robots);
  expect(await (await site("/hidden")).text()).toContain(robots);
  expect(await (await site("/")).text()).not.toContain(robots);

  const sitemap = await (await site("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://example.com/</loc>");
  expect(sitemap).not.toContain("/guide/install");
  expect(sitemap).not.toContain("/hidden");
  expect(await (await site("/llms.txt")).text()).not.toContain("Install");
  expect(await (await site("/llms-full.txt")).text()).not.toContain("guide/install");
  expect(await indexedPages(await site("/_vuesho/search/en.json"))).toEqual(["/"]);
});

test("the page data of a content page: its layout, the URL of its file, and its dates", async () => {
  const docs = collectionFrom(
    filesOf({
      "index.mdx": { title: "Home", layout: "home", date: new Date("2026-01-31T00:00:00Z") },
      "text.mdx": { title: "Text", date: "2026-02-01" },
      "wrong.mdx": { title: "Wrong", date: "soon" },
    }),
  );
  const app = createSite(docs.toSource())
    .plugins(recommendedPreset())
    .config({
      site: {
        git: { provider: "gitlab", url: "https://git.acme.dev/", user: "acme", repo: "docs" },
      },
    });
  const site = serveWithTheme(app);
  const ctx: Context = await contextOf(app);
  const content: PageContent = await (await site("/_vuesho/pages/index.json")).json();
  expect(content.pageData).toEqual({
    title: "Home",
    layout: "home",
    githubUrl: "https://git.acme.dev/acme/docs/-/blob/main/content/index.mdx",
    markdownUrl: "/index.md",
  });

  const [index, text, wrong] = ctx.getPages();
  expect(await ctx.getPageFile(index!)).toBe("content/index.mdx");
  expect(await ctx.getPageCreatedAt(index!)).toEqual(new Date("2026-01-31T00:00:00Z"));
  expect(await ctx.getPageCreatedAt(text!)).toEqual(new Date("2026-02-01"));
  await expect(ctx.getPageCreatedAt(wrong!)).rejects.toThrow(
    '[Vuesho] The page "wrong.mdx" has the date "soon", which is not a date: write it like 2026-01-31.',
  );
  expect(ctx.getLoader().getPageByHref("./text.mdx")?.page.url).toBe("/text");
});

test("the content of a page gives the fields of its page data that the plugins name, over those of the core", async () => {
  const files = filesOf({
    "index.mdx": { title: "Home" },
    "guide.mdx": { title: "Guide", description: "From the frontmatter" },
  });
  // The module of a compiled page exports the fields that the rules of its Markdown give.
  let loads = 0;
  const load = files.pages.load["./guide.mdx"]!;
  files.pages.load["./guide.mdx"] = async () => {
    loads++;
    return { ...(await load()), pageData: { words: 120, description: "From a rule" } };
  };
  const reader = (pageData?: string[]): Plugin => ({
    name: "reader",
    ...(pageData && { pageData }),
  });
  const docs = collectionFrom(files);
  const site = serveWithTheme(
    createSite(docs.toSource()).plugins(reader(["words", "description"])),
  );
  const guide: PageContent = await (await site(toPageDataPath("/guide"))).json();
  expect(guide.pageData).toEqual({ title: "Guide", description: "From a rule", words: 120 });
  const index: PageContent = await (await site(toPageDataPath("/"))).json();
  expect(index.pageData).toEqual({ title: "Home" });

  // A site whose plugins name no field reads no content for the page data.
  const ctx = await contextOf(createSite(docs.toSource()).plugins(reader()));
  loads = 0;
  expect(await ctx.getPageData(ctx.getPage("/guide")!)).toEqual({
    title: "Guide",
    description: "From the frontmatter",
  });
  expect(loads).toBe(0);
});

test("links the files and the repository of `site.git` on each host", async () => {
  const urls = async (git: NonNullable<SiteConfig["git"]>) => {
    const ctx = await contextOf(createSite(collection.toSource()).config({ site: { git } }));
    return {
      file: ctx.getFileUrl("content/my page.mdx"),
      props: await ctx.getLayoutProps({ lang: "en" }),
    };
  };
  const repo = { user: "acme", repo: "docs" };

  expect(await urls(repo)).toMatchObject({
    file: "https://github.com/acme/docs/blob/main/content/my%20page.mdx",
    props: { githubUrl: "https://github.com/acme/docs" },
  });
  const github = await contextOf(
    createSite(collection.toSource()).config({
      site: { git: { ...repo, branch: "dev", dir: "apps/docs/" } },
    }),
  );
  expect(github.getFileUrl("../../content/a.mdx")).toBe(
    "https://github.com/acme/docs/blob/dev/content/a.mdx",
  );
  expect(github.getFileUrl("../../../a.mdx")).toBeUndefined();

  const link = (name: string, url: string) => ({
    links: [
      { type: "icon", icon: expect.any(Function), text: name, label: name, url, external: true },
    ],
  });
  const gitlab = await urls({ ...repo, provider: "gitlab" });
  expect(gitlab.file).toBe("https://gitlab.com/acme/docs/-/blob/main/content/my%20page.mdx");
  expect(gitlab.props).toMatchObject(link("GitLab", "https://gitlab.com/acme/docs"));
  const { links } = await serializeLayoutProps(gitlab.props);
  expect(links![0]!.icon).toMatch(
    /^<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="m23\.6004/,
  );
  expect(gitlab.props.githubUrl).toBeUndefined();
  const bitbucket = await urls({ ...repo, provider: "bitbucket" });
  expect(bitbucket.file).toBe("https://bitbucket.org/acme/docs/src/main/content/my%20page.mdx");
  expect(bitbucket.props).toMatchObject(link("Bitbucket", "https://bitbucket.org/acme/docs"));

  await expect(
    contextOf(
      createSite(collection.toSource()).config({
        site: { git: { ...repo, url: "git.acme.dev" } },
      }),
    ),
  ).rejects.toThrow('[Vuesho] `site.git.url` is "git.acme.dev", which is not a URL');
});

test("`init` runs before the content loads, `configure` after it, each once per start of the site", async () => {
  const calls: string[] = [];
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins({
    name: "order",
    init() {
      calls.push("init");
      expect(() => this.getPages()).toThrow("read it from the `configure` hook on");
    },
    configure() {
      calls.push(`configure: ${this.getPages().length} page`);
    },
  });
  const get = serve(site);
  await get("/");
  await get("/");
  expect(calls).toEqual(["init", "configure: 1 page"]);
});

test("a later plugin wins a keyed head tag, a `title` tag replaces the default, and `site.description` describes a page without one", async () => {
  const site = createSite({ files: [note("index.md", "Home")] })
    .plugins(
      notesPlugin,
      {
        name: "first",
        head: () => [{ tag: "meta", attrs: { name: "theme-color", content: "a" } }],
      },
      {
        name: "second",
        head: () => [
          { tag: "meta", attrs: { name: "theme-color", content: "b" } },
          { tag: "title", content: "Custom" },
        ],
      },
    )
    .config({ site: { name: "Acme", description: "The docs of Acme." } });
  const html = await (await serve(site)("/")).text();
  expect(html).toContain('<meta name="theme-color" content="b">');
  expect(html).not.toContain('content="a"');
  expect(html).toContain("<title>Custom</title>");
  expect(html).toContain('<meta name="description" content="The docs of Acme.">');
});

test("`.plugins()` skips `false`, `null` and `undefined`, and flattens lists", async () => {
  const ping: Plugin = {
    name: "ping",
    routes({ createApi }) {
      createApi({ path: "/api/ping", GET: () => new Response("pong") });
    },
  };
  const site = createSite({ files: [note("index.md", "Home")] }).plugins(false, null, undefined, [
    [ping],
  ]);
  expect(await (await serve(site)("/api/ping")).text()).toBe("pong");
});

test("two handlers of one site with other Nitro presets start it each with its own", async () => {
  const site = createSite(collection.toSource()).plugins({
    name: "preset",
    routes({ createApi }) {
      createApi({ path: "/preset", GET: () => new Response(this.nitroPreset) });
    },
  });
  const presetOf = async (nitroPreset: string) => {
    const handler = createFetchHandler({ site, nitroPreset });
    return (await handler(new Request("http://localhost/preset"))).text();
  };
  expect(await presetOf("vercel")).toBe("vercel");
  expect(await presetOf("netlify")).toBe("netlify");
});

test("in development, a document whose content fails to load shows the error with Vite's client, so a fix reloads it", async () => {
  let fails = false;
  const site = createSite({
    files: async () => {
      if (fails) throw new Error("content/guide.md:3:1: Unexpected token");
      return [{ type: "page" as const, path: "index.md", data: { title: "Home" } }];
    },
  });
  const handler = createFetchHandler({
    site,
    base: "/docs/",
    reload: () => {},
  });
  const request = () =>
    handler(new Request("http://localhost/docs/", { headers: { Accept: "text/html" } }));
  expect((await request()).status).toBe(200);
  fails = true;
  await (await getSiteContext()).revalidateLoader().catch(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await request();
  expect(response.status).toBe(500);
  const html = await response.text();
  expect(html).toContain("content/guide.md:3:1: Unexpected token");
  expect(html).toContain('<script type="module" src="/docs/@vite/client"></script>');
});
