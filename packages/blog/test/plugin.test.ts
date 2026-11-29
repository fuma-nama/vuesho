import { expect, test } from "vitest";
import { createSite, type Plugin } from "vuesho/config";
import { defaultPageSchema } from "vuesho/content";
import { defineI18n } from "vuesho/i18n";
import { defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import type { PageContent } from "vuesho/config";
import { blogPlugin, type BlogPost } from "../src";
import { useBlogPosts } from "../src/theme/posts";
import { createContentPage, createContentSite, createTestApp } from "@vuesho/testing/app";
import { serve } from "@vuesho/testing/serve";
import { entry } from "./hydration/entry";

// The blog of a site, as its routes answer: the views of the index and of the tags, and the page data of the posts.

const page = (path: string, data: Record<string, unknown> = {}) => ({
  type: "page" as const,
  path,
  data: { title: path.replace(/(\.cn)?\.md$/, ""), ...data },
});

const posts = [
  page("old.md", { date: "2026-01-01", tags: ["News", "Release Notes"], authors: ["fuma"] }),
  page("new.md", { date: "2026-02-01", tags: ["news"], image: "/cover.png", description: "New" }),
  page("new.cn.md", { date: "2026-02-01", tags: ["新闻"] }),
];

/** The pages of the sources of these tests have their content and their date in their data. */
const content: Plugin = {
  name: "content",
  getPageBody: () => ({ html: "<p>Body</p>" }),
  getPageCreatedAt(page) {
    const { date } = page.data as { date?: string };
    return date === undefined ? undefined : new Date(date);
  },
};

const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });

function site(
  options: Partial<Parameters<typeof blogPlugin>[0]> = {},
  sources: { blog?: object[]; staleTime?: boolean } = {},
  ...plugins: Plugin[]
) {
  const files = sources.blog ?? posts;
  const app = createSite(
    {
      docs: { files: [page("index.md")] },
      blog: sources.staleTime
        ? { baseDir: "blog", files: () => files as typeof posts, staleTime: 60_000 }
        : { baseDir: "blog", files: files as typeof posts },
      news: { baseDir: "news", files: [page("hello.md", { date: "2025-01-01", tags: ["news"] })] },
    },
    { i18n },
  )
    .plugins(content, blogPlugin({ source: "blog", ...(options as object) }), ...plugins)
    .config({ site: { languages: { cn: { lang: "zh-CN" } } } });
  return serve(app);
}

const contentOf = (get: ReturnType<typeof site>, url: string) => get.content(url);

const propsOf = async (get: ReturnType<typeof site>, url: string) => {
  const own = await contentOf(get, url);
  return own?.kind === "view" ? own.props : undefined;
};

test("the index lists the posts of its language newest first, with their authors, tags and cover", async () => {
  const get = site({ authors: { fuma: { name: "Fuma Nama", image: "/fuma.png" } } });
  const index = await contentOf(get, "/en/blog");
  expect(index).toMatchObject({ kind: "view", type: "blog.index", pageData: { title: "Blog" } });
  expect(await propsOf(get, "/en/blog")).toEqual({
    tagsUrl: "/en/blog/tags",
    posts: [
      {
        url: "/en/blog/new",
        title: "new",
        description: "New",
        date: "2026-02-01T00:00:00.000Z",
        image: "/cover.png",
        authors: [],
        tags: [{ tag: "news", count: 2, url: "/en/blog/tags/news" }],
      },
      {
        url: "/en/blog/old",
        title: "old",
        date: "2026-01-01T00:00:00.000Z",
        authors: [{ name: "Fuma Nama", image: "/fuma.png" }],
        tags: [
          { tag: "news", count: 2, url: "/en/blog/tags/news" },
          { tag: "Release Notes", count: 1, url: "/en/blog/tags/release-notes" },
        ],
      },
    ],
  });
  // Each language has its own posts, with the posts of the default language that it has no translation of, and the
  // texts of its UI.
  expect(await contentOf(get, "/cn/blog")).toMatchObject({ pageData: { title: "博客" } });
  expect(await propsOf(get, "/cn/blog")).toMatchObject({
    tagsUrl: "/cn/blog/tags",
    posts: [
      {
        url: "/cn/blog/new",
        tags: [{ tag: "新闻", count: 1, url: encodeURI("/cn/blog/tags/新闻") }],
      },
      { url: "/cn/blog/old", tags: [{ tag: "News", url: "/cn/blog/tags/news" }, {}] },
    ],
  });
});

test("the tags page lists the tags by their number of posts, and the page of a tag lists its posts", async () => {
  const get = site();
  expect(await propsOf(get, "/en/blog/tags")).toEqual({
    indexUrl: "/en/blog",
    tags: [
      { tag: "news", count: 2, url: "/en/blog/tags/news" },
      { tag: "Release Notes", count: 1, url: "/en/blog/tags/release-notes" },
    ],
  });
  expect(await contentOf(get, "/en/blog/tags/release-notes")).toMatchObject({
    type: "blog.tag",
    pageData: { title: 'Tag "Release Notes"' },
    props: { tag: { tag: "Release Notes", count: 1 }, posts: [{ url: "/en/blog/old" }] },
  });
  // A tag no post has has no page.
  expect(await contentOf(get, "/en/blog/tags/missing")).toBeUndefined();
  expect((await get.build()).paths).toEqual(
    expect.arrayContaining([
      "/en/blog",
      "/en/blog/tags",
      "/en/blog/tags/news",
      "/en/blog/tags/release-notes",
      encodeURI("/cn/blog/tags/新闻"),
    ]),
  );
});

test("the page of a tag is at one segment of the URL, so a tag like `C#` or `CI/CD` has a page", async () => {
  const get = site({}, { blog: [page("tips.md", { date: "2026-03-01", tags: ["C#", "CI/CD"] })] });
  const { tags } = (await propsOf(get, "/en/blog/tags")) as { tags: { url: string }[] };
  const urls = tags.map((tag) => tag.url);
  expect(urls).toEqual(["/en/blog/tags/c%23", "/en/blog/tags/ci-cd"]);
  for (const url of urls) {
    const response = await get(url);
    expect(response.status).toBe(200);
  }
  expect((await get.build()).paths).toEqual(
    expect.arrayContaining(["/en/blog/tags/c%23", "/en/blog/tags/ci-cd"]),
  );
});

test("a post renders with the layout `blog.post`, with the posts written around it, unless it names a layout", async () => {
  const get = site(
    {},
    { blog: [...posts, page("plain.md", { date: "2025-06-01", layout: "home" })] },
  );
  const old = await contentOf(get, "/en/blog/old");
  expect(old?.pageData).toMatchObject({
    layout: "blog.post",
    blog: {
      indexUrl: "/en/blog",
      post: { url: "/en/blog/old", authors: [{ name: "fuma" }] },
      newer: { url: "/en/blog/new" },
      older: { url: "/en/blog/plain" },
    },
  });
  const newest = await contentOf(get, "/en/blog/new");
  expect(newest?.pageData).toMatchObject({ blog: { older: { url: "/en/blog/old" } } });
  expect(newest?.pageData).not.toHaveProperty("blog.newer");
  expect((await contentOf(get, "/en/blog/plain"))?.pageData).toMatchObject({
    layout: "home",
    blog: { newer: { url: "/en/blog/old" } },
  });
  // The pages of the other sources aren't posts.
  expect((await contentOf(get, "/en/news/hello"))?.pageData).not.toHaveProperty("blog");
});

test("`paths` moves or removes the index and the pages of tags", async () => {
  const moved = site({ paths: { index: false, tags: "/topics" } });
  expect(await contentOf(moved, "/en/blog")).toBeUndefined();
  expect(await propsOf(moved, "/en/topics")).toMatchObject({
    tags: [{ tag: "news" }, { tag: "Release Notes" }],
  });
  expect(await propsOf(moved, "/en/topics")).not.toHaveProperty("indexUrl");
  expect(await propsOf(moved, "/en/topics/news")).toMatchObject({ posts: [{}, {}] });

  const without = site({ paths: { tags: false } });
  expect(await contentOf(without, "/en/blog/tags")).toBeUndefined();
  const index = await propsOf(without, "/en/blog");
  expect(index).not.toHaveProperty("tagsUrl");
  expect(index).toMatchObject({ posts: [{ tags: [{ tag: "news", count: 2 }] }, {}] });
  expect(index).not.toHaveProperty("posts.0.tags.0.url");
});

test("the pages of the blog render on demand when the source of its posts is dynamic", async () => {
  const { paths } = await site({}, { staleTime: true }).build();
  expect(paths).not.toContain("/en/blog");
  expect(paths).not.toContain("/en/blog/tags/news");
  // A dynamic source can gain a tag, whose page then renders.
  const get = site({}, { staleTime: true });
  expect(await propsOf(get, "/en/blog/tags/news")).toMatchObject({ posts: [{}, {}] });
});

test("`getTags`, `getAuthors` and `getImage` give the fields of a post before its data", async () => {
  const get = site({
    getTags: (post) =>
      (post as { slugs: string[] }).slugs.at(-1) === "old" ? ["Custom"] : undefined,
    getAuthors: () => ["someone"],
    getImage: () => "/other.png",
  });
  expect(await propsOf(get, "/en/blog")).toMatchObject({
    posts: [
      {
        url: "/en/blog/new",
        authors: [{ name: "someone" }],
        image: "/other.png",
        tags: [{ tag: "news", count: 1 }],
      },
      { url: "/en/blog/old", tags: [{ tag: "Custom", count: 1, url: "/en/blog/tags/custom" }] },
    ],
  });
});

test("a post whose source gives a field of another type fails, naming it", async () => {
  // The site validates the fields of the plugins in the pages of every source.
  const get = site({}, { blog: [page("bad.md", { tags: "news" })] });
  await expect(get.content("/en/blog")).rejects.toThrow(
    "bad.md doesn't match the frontmatter fields of the plugins:\n  - tags: expected a list of strings",
  );
});

test("`useBlogPosts()` renders the posts of the page's language, which a build generates, and needs the plugin", async () => {
  const get = site({}, {});
  // The posts are a data route of the plugin, which a build generates for a static host, as every data route.
  const response = await get("/_blog/posts/cn.json");
  expect(response.status).toBe(200);
  const posts = (await response.json()) as BlogPost[];
  expect(posts).toEqual(await propsOf(get, "/cn/blog").then((props) => props?.posts));

  const Probe = defineComponent(() => {
    const own = useBlogPosts();
    return () => h("p", (own.value ?? []).map((post) => post.url).join(" "));
  });
  const probe = { ...entry, theme: { ...entry.theme, bodies: { probe: Probe as never } } };
  const content: PageContent = {
    url: "/cn",
    kind: "content",
    params: {},
    data: {},
    pageData: { title: "Home" },
    toc: [],
    body: { type: "probe", props: {} },
  };
  const page = createContentPage(content, { "/_blog/posts/cn.json": posts }, { lang: "cn" });
  const { app } = await createTestApp(createContentSite(probe), page);
  expect(await renderToString(app)).toContain(`<p>${posts.map((post) => post.url).join(" ")}</p>`);

  // Without the plugin, the route of the posts has no value, which fails the render as an error of the build.
  const missing = await createTestApp(
    createContentSite(probe),
    createContentPage(content, {}, { lang: "cn" }),
  );
  const context: Record<string, unknown> = {};
  await renderToString(missing.app, context);
  expect([...(context["vuesho:buildErrors"] as Set<string>)]).toEqual([
    "`useBlogPosts()` reads the posts of `blogPlugin()`: list the plugin in `.plugins()` of `vuesho.config.ts`.",
  ]);
});

test("the fields of the plugin validate the frontmatter of the pages of a site, naming a field of another type", async () => {
  const probe: Plugin = {
    name: "probe",
    routes({ createApi }) {
      createApi({
        path: "/api/validate",
        GET: async () => {
          const valid = await this.validateFrontmatter(defaultPageSchema, {
            title: "A",
            tags: ["a"],
            authors: ["fuma"],
            image: "/a.png",
          });
          const invalid = await this.validateFrontmatter(defaultPageSchema, {
            title: "B",
            tags: "news",
          }).catch((error: Error) => error.message);
          return Response.json({ valid, invalid });
        },
      });
    },
  };
  const { valid, invalid } = await (await site({}, {}, probe)("/api/validate")).json();
  expect(valid).toMatchObject({ title: "A", tags: ["a"], authors: ["fuma"], image: "/a.png" });
  expect(invalid).toContain("tags");
  expect(invalid).toContain("expected a list of strings");
});
