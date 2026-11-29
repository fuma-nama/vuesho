import { expect, test } from "vitest";
import type { AppShape, CustomPageOptions, Plugin } from "../../src/site/plugin";
import { recommendedPreset } from "../../src/plugins/preset";
import { createSite } from "../../src/site/site";
import type { SourceFile } from "../../src/site/types";
import { buildRSS, rssPlugin } from "../../src/plugins/rss";
import { robotsPlugin } from "../../src/plugins/robots";
import { buildSitemap } from "../../src/plugins/sitemap";
import { ogImagePlugin } from "../../src/plugins/og-image";
import { defineI18n } from "../../src/i18n/index";
import type { CustomPageInput } from "../../src/routes/routes";
import { serve } from "@vuesho/testing/serve";

type Data = {
  title: string;
  description?: string;
  date?: string;
  hidden?: boolean;
  noindex?: boolean;
  colorMode?: "light" | "dark" | "system";
};
const file = (path: string, data: Data): SourceFile<{ pageData: Data; metaData: {} }> => ({
  type: "page",
  path,
  data,
});
const files = [
  file("index.md", { title: "Home" }),
  file("blog/hello.md", { title: "Hello", description: "The first post", date: "2026-01-10" }),
  file("blog/world.md", { title: "World", date: "2026-03-01" }),
  file("blog/hidden.md", { title: "Hidden", date: "2026-04-01", hidden: true }),
  file("blog/internal.md", { title: "Internal", date: "2026-05-01" }),
  file("hello.cn.md", { title: "你好", date: "2026-02-01" }),
  file("blog/hello.cn.md", { title: "你好", date: "2026-02-01" }),
];

const dates: Plugin = {
  name: "dates",
  getPageCreatedAt: (page) => {
    const { date } = page.data as Data;
    return date === undefined ? undefined : new Date(date);
  },
  getPageLastModified: (page) => (page.url === "/" ? new Date("2026-06-01T00:00:00Z") : undefined),
  transformPage: (_, { path }) => (path.endsWith("/blog/internal") ? { noindex: true } : undefined),
};

const i18n = defineI18n({
  languages: ["en", "cn"],
  defaultLanguage: "en",
  hideLocale: "default-locale",
});
const page = (path: string, options?: CustomPageOptions): CustomPageInput => ({
  file: `src/pages${path}.vue`,
  path,
  options: () => options,
});

const siteOf = (preset: Parameters<typeof recommendedPreset<AppShape>>[0] = {}) =>
  createSite({ files }, { i18n })
    .plugins(dates, recommendedPreset({ search: false, llms: false, ...preset }))
    .config({
      site: {
        name: "Docs",
        baseUrl: "https://example.com",
        languages: { cn: { lang: "zh-CN", name: "文档", description: "中文文档" } },
      },
    });

test("the sitemap: default entries, `getEntry` on every page, `filter` and additional entries, with the base path", async () => {
  const envs: string[] = [];
  const get = serve(
    siteOf({
      sitemap: {
        filter: ({ page, path }) =>
          !(page?.data as Data | undefined)?.hidden && path !== "/cn/about",
        getEntry(entry, env) {
          envs.push(`${env.page ? "page" : "route"}:${env.path}:${env.lang}`);
          if (env.path !== "/about") return entry;
          return {
            ...entry,
            changefreq: "monthly",
            priority: 0.5,
            lastmod: "2026-01-31",
            images: [{ loc: "/og.png", title: "A & B" }],
          };
        },
        additionalEntries() {
          return [{ loc: this.localizePath("cn", "/showcase/acme") }, { loc: "https://acme.dev/" }];
        },
      },
    }),
    { base: "/docs/", pages: [page("/about")] },
  );
  const sitemap = await (await get("/docs/sitemap.xml")).text();
  const urls = sitemap.split("\n").filter((line) => line.startsWith("  <url>"));
  expect(urls).toEqual([
    "  <url><loc>https://example.com/docs/</loc><lastmod>2026-06-01T00:00:00.000Z</lastmod></url>",
    '  <url><loc>https://example.com/docs/blog/hello</loc><xhtml:link rel="alternate" hreflang="en" href="https://example.com/docs/blog/hello"/><xhtml:link rel="alternate" hreflang="zh-CN" href="https://example.com/docs/cn/blog/hello"/><xhtml:link rel="alternate" hreflang="x-default" href="https://example.com/docs/blog/hello"/></url>',
    "  <url><loc>https://example.com/docs/blog/world</loc></url>",
    '  <url><loc>https://example.com/docs/cn/blog/hello</loc><xhtml:link rel="alternate" hreflang="en" href="https://example.com/docs/blog/hello"/><xhtml:link rel="alternate" hreflang="zh-CN" href="https://example.com/docs/cn/blog/hello"/><xhtml:link rel="alternate" hreflang="x-default" href="https://example.com/docs/blog/hello"/></url>',
    "  <url><loc>https://example.com/docs/cn/hello</loc></url>",
    // The page of a custom page that `filter` leaves out, and its link from its translation.
    "  <url><loc>https://example.com/docs/about</loc><lastmod>2026-01-31</lastmod><changefreq>monthly</changefreq><priority>0.5</priority><image:image><image:loc>https://example.com/docs/og.png</image:loc><image:title>A &amp; B</image:title></image:image></url>",
    "  <url><loc>https://example.com/docs/cn/showcase/acme</loc></url>",
    "  <url><loc>https://acme.dev/</loc></url>",
  ]);
  expect(envs.sort()).toEqual([
    "page:/:en",
    "page:/blog/hello:en",
    "page:/blog/world:en",
    "page:/cn/blog/hello:cn",
    "page:/cn/hello:cn",
    "route:/about:en",
  ]);
  expect((await get.build()).paths).toContain("/docs/sitemap.xml");
});

test("the sitemap fails with the entry that has a date that is not one", async () => {
  const get = serve(siteOf({ sitemap: { getEntry: (entry) => ({ ...entry, lastmod: "soon" }) } }));
  await expect(get("/sitemap.xml")).rejects.toThrow(
    'The sitemap entry of https://example.com/ has the date "soon", which is not a date',
  );
});

test("buildSitemap writes Google's extensions, escaped", () => {
  const xml = buildSitemap([
    {
      loc: "https://example.com/watch?a=1&b=2",
      videos: [
        {
          thumbnail_loc: "https://example.com/t.png",
          title: "<Intro>",
          description: "Intro",
          player_loc: { loc: "https://example.com/player", allow_embed: true },
          duration: 60,
          family_friendly: false,
          tag: ["a", "b"],
          restriction: { relationship: "allow", countries: ["US", "CA"] },
          uploader: { name: "Fuma", info: "https://example.com/u?x=1&y=2" },
        },
      ],
      news: {
        publication: { name: "News", language: "en" },
        publication_date: new Date("2026-01-01T00:00:00Z"),
        title: "Hi",
      },
    },
  ]);
  expect(xml).toContain("<loc>https://example.com/watch?a=1&amp;b=2</loc>");
  expect(xml).toContain(
    '<video:video><video:thumbnail_loc>https://example.com/t.png</video:thumbnail_loc><video:title>&lt;Intro&gt;</video:title><video:description>Intro</video:description><video:player_loc allow_embed="yes">https://example.com/player</video:player_loc><video:duration>60</video:duration><video:family_friendly>no</video:family_friendly><video:restriction relationship="allow">US CA</video:restriction><video:uploader info="https://example.com/u?x=1&amp;y=2">Fuma</video:uploader><video:tag>a</video:tag><video:tag>b</video:tag></video:video>',
  );
  expect(xml).toContain(
    "<news:news><news:publication><news:name>News</news:name><news:language>en</news:language></news:publication><news:publication_date>2026-01-01T00:00:00.000Z</news:publication_date><news:title>Hi</news:title></news:news>",
  );
});

test("robots.txt: rules with the base path, the sitemap and additional content", async () => {
  const get = serve(
    siteOf({
      robots: {
        rules: [
          { userAgent: "*", allow: "/", disallow: ["/private", "/*.pdf$", "/ü"] },
          { userAgent: ["GPTBot", "CCBot"], disallow: "/", crawlDelay: 10 },
        ],
        additionalContent: "Host: example.com\n",
      },
    }),
    { base: "/docs/" },
  );
  expect(await (await get("/docs/robots.txt")).text()).toBe(
    [
      "User-agent: *",
      "Allow: /docs/",
      "Disallow: /docs/private",
      "Disallow: /docs/*.pdf$",
      "Disallow: /docs/%C3%BC",
      "",
      "User-agent: GPTBot",
      "User-agent: CCBot",
      "Disallow: /docs/",
      "Crawl-delay: 10",
      "",
      "Sitemap: https://example.com/docs/sitemap.xml",
      "",
      "Host: example.com",
      "",
    ].join("\n"),
  );
  const moved = serve(siteOf({ sitemap: { path: "/sitemap-docs.xml" } }));
  expect(await (await moved("/robots.txt")).text()).toContain(
    "Sitemap: https://example.com/sitemap-docs.xml",
  );
  const none = serve(siteOf({ sitemap: false }));
  expect(await (await none("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
  // The sitemap stays, without its link in the file.
  const unlinked = serve(siteOf({ robots: { sitemap: false } }));
  expect(await (await unlinked("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
  expect((await unlinked("/sitemap.xml")).status).toBe(200);
  const elsewhere = (sitemap: string) =>
    serve(
      createSite({ files }).plugins(
        recommendedPreset({ search: false, llms: false, rss: false, robots: { sitemap } }),
      ),
    );
  expect(await (await elsewhere("https://cdn.example.com/sitemap.xml")("/robots.txt")).text()).toBe(
    "User-agent: *\nAllow: /\n\nSitemap: https://cdn.example.com/sitemap.xml\n",
  );
  expect(await (await elsewhere("/sitemap.xml")("/robots.txt")).text()).toBe(
    "User-agent: *\nAllow: /\n",
  );
  const alone = serve(
    createSite({ files })
      .plugins(robotsPlugin())
      .config({ site: { baseUrl: "https://example.com" } }),
  );
  expect(await (await alone("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
  const renamed = serve(createSite({ files }).plugins(robotsPlugin({ path: "/robots-docs.txt" })));
  expect(await (await renamed("/robots-docs.txt")).text()).toBe("User-agent: *\nAllow: /\n");
  expect((await renamed("/robots.txt")).status).toBe(404);
});

test("the RSS feed of each language: dated pages, newest first, `filter`, `getItem`, the channel and additional items", async () => {
  const get = serve(
    siteOf({
      rss: {
        limit: 3,
        filter: ({ page }) => !(page!.data as Data).hidden,
        channel: ({ lang }) => (lang === "en" ? { title: "Blog", image: "/logo.png" } : {}),
        getItem: (item, { page, lang }) =>
          page.url.startsWith("/blog/") ? { ...item, categories: [lang] } : item,
        additionalItems: ({ lang }) =>
          lang === "en"
            ? [
                {
                  title: "Release",
                  link: "https://github.com/acme/releases",
                  pubDate: "2026-02-15",
                },
              ]
            : [],
      },
    }),
    { base: "/docs/" },
  );
  const en = await get("/docs/rss.xml");
  expect(en.headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
  expect(await en.text()).toBe(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
      "<channel>",
      "<title>Blog</title>",
      "<link>https://example.com/docs/</link>",
      "<description>Blog</description>",
      "<language>en</language>",
      "<lastBuildDate>Mon, 01 Jun 2026 00:00:00 GMT</lastBuildDate>",
      '<atom:link href="https://example.com/docs/rss.xml" rel="self" type="application/rss+xml"/>',
      "<image><url>https://example.com/docs/logo.png</url><title>Blog</title><link>https://example.com/docs/</link></image>",
      "<item><title>Home</title><link>https://example.com/docs/</link><guid>https://example.com/docs/</guid><pubDate>Mon, 01 Jun 2026 00:00:00 GMT</pubDate></item>",
      "<item><title>World</title><link>https://example.com/docs/blog/world</link><guid>https://example.com/docs/blog/world</guid><pubDate>Sun, 01 Mar 2026 00:00:00 GMT</pubDate><category>en</category></item>",
      "<item><title>Release</title><link>https://github.com/acme/releases</link><guid>https://github.com/acme/releases</guid><pubDate>Sun, 15 Feb 2026 00:00:00 GMT</pubDate></item>",
      "</channel>",
      "</rss>",
      "",
    ].join("\n"),
  );
  const cn = await (await get("/docs/cn/rss.xml")).text();
  expect(cn).toContain("<title>文档</title>");
  expect(cn).toContain("<description>中文文档</description>");
  expect(cn).toContain("<language>zh-CN</language>");
  expect(cn).toContain("<link>https://example.com/docs/cn</link>");
  expect(cn).toContain(
    "<item><title>你好</title><link>https://example.com/docs/cn/blog/hello</link>",
  );
  expect(cn).not.toContain("Release");

  const html = await (await get("/docs/cn/blog/hello")).text();
  expect(html).toContain(
    '<link rel="alternate" type="application/rss+xml" title="文档" href="/docs/cn/rss.xml">',
  );
  expect(await (await get("/docs/blog/world")).text()).toContain(
    '<link rel="alternate" type="application/rss+xml" title="Blog" href="/docs/rss.xml">',
  );
  expect((await get.build()).paths).toEqual(
    expect.arrayContaining(["/docs/rss.xml", "/docs/cn/rss.xml"]),
  );
});

test("the feed and `llms.txt` of the default language are at the root, whatever `hideLocale` says", async () => {
  const get = serve(
    createSite({ files }, { i18n: defineI18n({ ...i18n, hideLocale: "never" }) })
      .plugins(recommendedPreset({ search: false, sitemap: false }))
      .config({ site: { baseUrl: "https://example.com", languages: { cn: { lang: "zh-CN" } } } }),
  );
  for (const path of ["/rss.xml", "/cn/rss.xml", "/llms.txt", "/cn/llms.txt"]) {
    expect((await get(path)).status, path).toBe(200);
  }
  expect((await get("/en/rss.xml")).status).toBe(404);
});

test("the RSS feed follows its content: generated with a static source, on demand with a dynamic one, and once by a static output", async () => {
  const dynamic = (options = {}) =>
    serve(
      createSite({ files: () => files })
        .plugins(dates, rssPlugin())
        .config({ site: { name: "Docs", baseUrl: "https://example.com" } }),
      options,
    );
  expect((await dynamic().build()).paths).not.toContain("/rss.xml");
  expect(await (await dynamic()("/rss.xml")).text()).toContain("<title>World</title>");

  const output = dynamic({ static: true });
  expect((await output.build()).paths).toContain("/rss.xml");
  expect(await (await output.prerenderer("/rss.xml")).text()).toContain("<title>World</title>");
});

test("buildRSS writes the content, a guid that is no link, and escapes", () => {
  const xml = buildRSS({
    title: "A & B",
    link: "https://example.com",
    description: "<feed>",
    copyright: "© Acme",
    items: [
      {
        title: "Post",
        link: "https://example.com/post",
        guid: "post-1",
        content: "<p>a ]]> b</p>",
        author: "me@example.com (Me)",
      },
    ],
  });
  expect(xml).toContain("<title>A &amp; B</title>");
  expect(xml).toContain("<description>&lt;feed&gt;</description>");
  expect(xml).toContain("<copyright>© Acme</copyright>");
  // No item has a date, so the feed has none either.
  expect(xml).not.toContain("lastBuildDate");
  expect(xml).toContain(
    '<item><title>Post</title><link>https://example.com/post</link><guid isPermaLink="false">post-1</guid><content:encoded><![CDATA[<p>a ]]]]><![CDATA[> b</p>]]></content:encoded><author>me@example.com (Me)</author></item>',
  );
});

test("a site lists the RSS plugin without its `head` to leave out the link to the feed", async () => {
  const get = serve(
    createSite({ files })
      .plugins(dates, { ...rssPlugin(), head: undefined }, recommendedPreset({ rss: false }))
      .config({ site: { name: "Docs", baseUrl: "https://example.com" } }),
  );
  expect(await (await get("/blog/world")).text()).not.toContain("application/rss+xml");
  expect(await (await get("/rss.xml")).text()).toContain("<title>World</title>");
});

test("a page with `noindex` in its frontmatter is in no output, which a `filter` can't bring back", async () => {
  const all = () => true;
  const get = serve(
    createSite({
      files: [
        file("index.md", { title: "Home" }),
        file("shown.md", { title: "Shown", date: "2026-03-01" }),
        file("hidden.md", { title: "Hidden", date: "2026-04-01", noindex: true }),
      ],
    })
      .plugins(
        dates,
        recommendedPreset({
          sitemap: { filter: all },
          rss: { filter: all },
          llms: { filter: all },
          search: { filter: all, render: "dynamic" },
        }),
        ogImagePlugin({ filter: all }),
      )
      .config({ site: { name: "Docs", baseUrl: "https://example.com" } }),
  );
  const hidden = await get.content("/hidden");
  expect(hidden?.pageData.noindex).toBe(true);
  expect(hidden?.head).toContainEqual({
    tag: "meta",
    attrs: { name: "robots", content: "noindex" },
  });
  for (const path of ["/sitemap.xml", "/rss.xml", "/llms.txt", "/llms-full.txt"]) {
    const text = await (await get(path)).text();
    expect(text, path).toMatch(/Shown|\/shown/);
    expect(text, path).not.toMatch(/Hidden|\/hidden/);
  }
  expect(await get.search("Shown")).not.toEqual([]);
  expect(await get.search("Hidden")).toEqual([]);
  // No Open Graph image, in its head or at its URL.
  const image = (path: string) =>
    get
      .content(path)
      .then((content) => content?.head?.find((tag) => tag.attrs?.property === "og:image"));
  expect(await image("/shown")).toBeDefined();
  expect(await image("/hidden")).toBeUndefined();
  expect((await get("/hidden.webp")).status).toBe(404);
});

test("`colorMode` of a page's frontmatter reaches its page data", async () => {
  const get = serve(
    createSite({
      files: [
        file("index.md", { title: "Home" }),
        file("dark.md", { title: "Dark", colorMode: "dark" }),
      ],
    }),
  );
  expect((await get.content("/dark"))?.pageData.colorMode).toBe("dark");
  expect((await get.content("/"))?.pageData.colorMode).toBeUndefined();
});

test("the `filter` of `llmsPlugin()` takes the page of a route too, which then has no Markdown version", async () => {
  const views: Plugin<AppShape, { views: { plain: {} } }> = {
    name: "views",
    routes({ createView }) {
      for (const path of ["/changelog", "/roadmap"]) {
        createView({
          path,
          data: { title: path.slice(1) },
          view: () => ({ type: "plain", props: {} }),
          markdown: () => "Text.",
        });
      }
    },
  };
  const get = serve(
    createSite({ files: [file("index.md", { title: "Home" })] }).plugins(
      views,
      recommendedPreset({ search: false, llms: { filter: ({ path }) => path !== "/roadmap" } }),
    ),
  );
  expect((await get.content("/changelog"))?.pageData.markdownUrl).toBe("/changelog.md");
  expect((await get.content("/roadmap"))?.pageData.markdownUrl).toBeUndefined();
  expect((await get("/changelog.md")).status).toBe(200);
  expect((await get("/roadmap.md")).status).toBe(404);
  expect((await get.build()).paths).not.toContain("/roadmap.md");
});

test("a page shown in the fallback language stays in the search of its language, unless the page it shows has `noindex`", async () => {
  const get = serve(
    createSite(
      {
        files: [
          file("index.md", { title: "Home" }),
          file("index.cn.md", { title: "首页" }),
          file("shown.md", { title: "Shown" }),
          file("hidden.md", { title: "Hidden", noindex: true }),
        ],
      },
      { i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }) },
    ).plugins(recommendedPreset({ search: { render: "dynamic" } })),
  );
  const urls = async (query: string, lang: string) =>
    ((await get.search(query, lang)) as { url: string }[]).map(({ url }) => url);
  expect(await urls("Shown", "cn")).toContain("/cn/shown");
  expect(await urls("Hidden", "cn")).toEqual([]);
  expect(await urls("Hidden", "en")).toEqual([]);
});
