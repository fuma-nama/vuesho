import { expect, test } from "vitest";
import { getSiteContext } from "../../src/site/context";
import type { Plugin } from "../../src/site/plugin";
import { FORM } from "../../src/routes/routes";
import type { MarkdownContext } from "../../src/markdown/outputs-server";
import { createSite } from "../../src/site/site";
import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { recommendedPreset } from "../../src/plugins/preset";
import { MARKDOWN_ACCEPT, llmsPlugin, type LLMsOptions } from "../../src/plugins/llms.txt";
import { toPageDataPath } from "../../src/pages/app-data";
import type { PageContent, SourceFile } from "../../src/site/types";
import type { CustomPageInput } from "../../src/routes/routes";
import { h } from "vue";
import { MdComponent, MdRoot } from "../../src/app/outputs";
import { collectionFrom, collectionOf, filesOf } from "../collection";
import { serve } from "@vuesho/testing/serve";
import {
  collection,
  customPages,
  i18nSite,
  noteFiles,
  notesPlugin,
  serveWithTheme,
  theme,
} from "../sites";

test("the Markdown of a page has the title of its page data, and a page without text has its title and description", async () => {
  const site = serveWithTheme(
    createSite({
      files: [
        { type: "page", path: "index.md", data: { title: "Home" } },
        { type: "page", path: "card.md", data: { title: "Card", description: "A card" } },
      ],
    }).plugins(
      {
        name: "title",
        transformPage: (_data, { path }) => (path === "/card" ? { title: "The card" } : undefined),
      },
      recommendedPreset(),
    ),
  );
  expect(await (await site("/card.md")).text()).toBe("# The card\n\nA card\n");
  expect(await (await site("/index.md")).text()).toBe("# Home\n");
  const card: PageContent = await (await site(toPageDataPath("/card"))).json();
  expect(card.pageData.markdownUrl).toBe("/card.md");
  expect(await (await site("/llms-full.txt")).text()).toBe("# Home\n\n# The card\n\nA card");
});

test("`llms-full.txt` has the pages in the order of the page tree", async () => {
  const site = serveWithTheme(
    createSite({
      files: [
        { type: "page", path: "a.md", data: { title: "A" } },
        { type: "page", path: "b.md", data: { title: "B" } },
        { type: "meta", path: "meta.json", data: { pages: ["b", "a"] } },
      ],
    }).plugins(recommendedPreset()),
  );
  expect(await (await site("/llms-full.txt")).text()).toBe("# B\n\n# A");
});

test("`llmsPlugin()` answers a request for a page that prefers Markdown with its Markdown, unless `negotiate` is off", async () => {
  const site = serveWithTheme(createSite(collection.toSource()).plugins(recommendedPreset()));
  const markdown = await site("/guide/install", { headers: { Accept: "text/markdown" } });
  expect(markdown.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(markdown.headers.get("Vary")).toBe("Accept");
  expect(markdown.headers.get("Cache-Control")).toBe("private");
  expect(await markdown.text()).toContain("# Install");
  const html = await site("/guide/install", { headers: { Accept: "text/html" } });
  expect(html.headers.get("Content-Type")).toContain("text/html");
  expect(html.headers.get("Vary")).toBe("Accept");
  const data = await site(toPageDataPath("/guide/install"), {
    headers: { Accept: "text/markdown" },
  });
  expect(data.headers.get("Content-Type")).toContain("application/json");

  const off = serveWithTheme(
    createSite(collection.toSource()).plugins(recommendedPreset({ llms: { negotiate: false } })),
  );
  const page = await off("/guide/install", { headers: { Accept: "text/markdown" } });
  expect(page.headers.get("Content-Type")).toContain("text/html");
  expect(page.headers.get("Vary")).toBeNull();
});

test("a host answers a page the build generates with its Markdown for a value of `Accept` that names Markdown without a lower `q`, which `isMarkdownPreferred()` always prefers", () => {
  const matches = (accept: string) => new RegExp(`^(?:${MARKDOWN_ACCEPT})$`).test(accept);
  const prefers = (accept: string) =>
    isMarkdownPreferred(new Request("http://localhost/", { headers: { Accept: accept } }));
  const markdown = [
    "text/markdown",
    "text/markdown, text/html, */*",
    "text/html, text/markdown",
    " text/x-markdown",
    "text/plain",
    "application/json, text/plain, */*",
    "text/markdown;charset=utf-8",
    "text/markdown ; q=1.0",
  ];
  for (const accept of markdown) {
    expect(prefers(accept), accept).toBe(true);
    expect(matches(accept), accept).toBe(true);
  }
  const html = [
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "*/*",
    "text/html, text/markdown;q=0.5",
    "text/markdown;q=0",
    "text/markdown;Q=0.5, text/html",
    "text/markdownish",
  ];
  for (const accept of html) {
    expect(prefers(accept), accept).toBe(false);
    expect(matches(accept), accept).toBe(false);
  }
  expect(prefers("text/markdown;q=0.9, text/html;q=0.8")).toBe(true);
  expect(matches("text/markdown;q=0.9, text/html;q=0.8")).toBe(false);
});

test("the build negotiates each page it generates with the Markdown it generates for it, at their URLs, unless `negotiate` is off", async () => {
  const build = (llms: LLMsOptions = {}) =>
    serve(createSite(collection.toSource()).plugins(recommendedPreset({ llms })), {
      base: "/docs/",
      trailingSlash: true,
      pages: customPages,
      theme,
    }).build();
  const { negotiated } = await build();
  const negotiation = (url: string, to: string) => ({
    url,
    to,
    header: "Accept",
    value: `^(?:${MARKDOWN_ACCEPT})$`,
  });
  expect(negotiated).toEqual([
    negotiation("/docs/guide/install/", "/docs/guide/install.md"),
    negotiation("/docs/", "/docs/index.md"),
  ]);
  expect((await build({ negotiate: false })).negotiated).toEqual([]);
});

test('with `hideLocale: "always"`, a request for a page that prefers Markdown gets the Markdown of the page in the language of the reader', async () => {
  const site = i18nSite("always");
  const markdown = (headers: Record<string, string> = {}) =>
    site("/guide/install", { headers: { Accept: "text/markdown", ...headers } });
  const english = await markdown();
  expect(english.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(english.headers.get("Vary")).toBe("Accept, Cookie, Accept-Language");
  expect(await english.text()).toContain("# Install");
  expect(await (await markdown({ Cookie: "FD_LOCALE=cn" })).text()).toContain("# 安装");
  const data = await site(toPageDataPath("/cn/guide/install"), {
    headers: { Accept: "text/markdown" },
  });
  expect(data.headers.get("Content-Type")).toContain("application/json");
});

test("`index` changes the text of each `llms.txt`", async () => {
  const sections = collectionOf({
    "index.mdx": { title: "Home" },
    "api/index.mdx": { title: "API" },
    "api/meta.json": { title: "API", root: true },
  });
  const site = serveWithTheme(
    createSite(sections.toSource()).plugins(
      recommendedPreset({
        llms: {
          section: () => ({ collapse: true }),
          index: (text, { path }) =>
            path === "/llms.txt" ? `${text}\n\n## Optional\n\n- [Blog](https://example.com)` : text,
        },
      }),
    ),
  );
  expect(await (await site("/llms.txt")).text()).toMatch(/\n## Optional\n\n- \[Blog\]/);
  const api = await (await site("/api/llms.txt")).text();
  expect(api).toContain("# API");
  expect(api).not.toContain("Optional");
});

test("a root folder of the page tree is a section, with its own files that `llms.txt` links to", async () => {
  const sections = collectionOf({
    "index.mdx": { title: "Home" },
    "docs/index.mdx": { title: "Docs" },
    "docs/start.mdx": { title: "Start", description: "Begin here" },
    "docs/meta.json": { title: "Docs", root: true },
    "api/index.mdx": { title: "API" },
    "api/meta.json": { title: "API", root: true },
  });
  const site = serveWithTheme(
    createSite(sections.toSource())
      .plugins(
        recommendedPreset({
          llms: { section: (folder) => (folder.name === "API" ? { collapse: true } : true) },
        }),
      )
      .config({ site: { baseUrl: "https://example.com" } }),
  );

  const llms = await (await site("/llms.txt")).text();
  expect(llms).toContain("- [Docs](https://example.com/docs/llms-full.txt)");
  expect(llms).toContain("  - [Start](https://example.com/docs/start.md): Begin here");
  expect(llms).toContain("- [API](https://example.com/api/llms.txt)");
  expect(llms).not.toContain("api.md");
  const docs = await (await site("/docs/llms-full.txt")).text();
  expect(docs).toContain("# Start");
  expect(docs).not.toContain("# API");
  expect(await (await site("/api/llms.txt")).text()).toContain(
    "[All pages](https://example.com/api/llms-full.txt)",
  );
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/docs/llms-full.txt", "/api/llms.txt", "/api/llms-full.txt"]),
  );
});

test("a section of pages with `noindex` has no files, and a section of a dynamic source follows it", async () => {
  const files: SourceFile<{ pageData: { title: string; root?: boolean }; metaData: {} }>[] = [
    { type: "page", path: "index.md", data: { title: "Home" } },
    { type: "page", path: "docs/start.md", data: { title: "Start" } },
    { type: "page", path: "docs/next.md", data: { title: "Next" } },
    { type: "meta", path: "docs/meta.json", data: { title: "Docs", root: true } },
    { type: "page", path: "internal/notes.md", data: { title: "Notes" } },
    { type: "meta", path: "internal/meta.json", data: { title: "Internal", root: true } },
  ];
  const hidden: Plugin = {
    name: "hidden",
    transformPage: (_data, { path }) =>
      path.startsWith("/internal") ? { noindex: true } : undefined,
  };
  const site = serveWithTheme(createSite({ files }).plugins(hidden, recommendedPreset()));
  expect(await (await site("/llms.txt")).text()).not.toContain("Internal");
  expect((await site("/internal/llms-full.txt")).status).toBe(404);
  expect(await (await site("/docs/llms-full.txt")).text()).toBe("# Next\n\n# Start");
  const { paths } = await site.build();
  expect(paths).toContain("/docs/llms-full.txt");
  expect(paths).not.toContain("/internal/llms-full.txt");

  let current = files.slice(0, 1);
  const dynamic = serveWithTheme(createSite({ files: () => current }).plugins(recommendedPreset()));
  expect((await dynamic("/docs/llms-full.txt")).status).toBe(404);
  current = files.slice(0, 4);
  getSiteContext().invalidateLoader();
  expect(await (await dynamic("/docs/llms-full.txt")).text()).toBe("# Next\n\n# Start");
  expect(await (await dynamic("/docs/start.md")).text()).toBe("# Start\n");
  expect((await dynamic("/docs/notes.txt")).status).toBe(404);
  const moved = serveWithTheme(
    createSite({ files: () => current }).plugins(
      recommendedPreset({ llms: { path: "/ai.txt", full: false } }),
    ),
  );
  expect((await moved("/ai.txt")).status).toBe(200);
  expect((await moved("/llms.txt")).status).toBe(404);
  expect((await moved("/llms-full.txt")).status).toBe(404);
  expect((await moved("/docs/llms-full.txt")).status).toBe(200);
});

test("a page has `markdownUrl` when the route of the Markdown serves it, not a view made after it", async () => {
  const markdown = () => "Text.";
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins(llmsPlugin(), {
      name: "later",
      routes: ({ createView }) =>
        createView({ path: "/early", view: () => ({ type: "x", props: {} }), markdown }),
      deriveRoutes: ({ createView }) =>
        createView({ path: "/late", view: () => ({ type: "x", props: {} }), markdown }),
    }),
  );
  const early: PageContent = await (await site(toPageDataPath("/early"))).json();
  expect(early.pageData.markdownUrl).toBe("/early.md");
  expect((await site("/early.md")).status).toBe(200);
  const late: PageContent = await (await site(toPageDataPath("/late"))).json();
  expect(late.pageData.markdownUrl).toBeUndefined();
  expect((await site("/late.md")).status).toBe(404);
});

test("a page route with a `markdown` function has its Markdown at `<page>.md`, read when it is requested", async () => {
  const calls: string[] = [];
  const releases = ["1.0", "2.0"];
  const versionOf = (params: { version: string[] }) => params.version.join("/");
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins(
      {
        name: "changelog",
        routes({ createView }) {
          createView({
            path: "/changelog",
            data: { title: "Changelog", description: "What changed" },
            view: () => ({ type: "changelog", props: {} }),
            markdown: () => (calls.push("/changelog"), "The changes."),
          });
          createView({
            path: "/releases/[...version]",
            render: "dynamic",
            data: ({ params }) =>
              releases.includes(versionOf(params))
                ? { title: `Release ${versionOf(params)}` }
                : undefined,
            view: ({ params }) => ({ type: "release", props: { version: versionOf(params) } }),
            markdown: ({ params, request }) => {
              calls.push(`/releases/${versionOf(params)}`);
              return `Requested at ${new URL(request!.url).pathname}.`;
            },
          });
          createView({ path: "/plain", view: () => ({ type: "plain", props: {} }) });
        },
      },
      recommendedPreset(),
    ),
  );
  await site("/");
  expect(calls).toEqual([]);

  expect(await (await site("/changelog.md")).text()).toBe(
    "# Changelog\n\nWhat changed\n\nThe changes.\n",
  );
  const changelog: PageContent = await (await site(toPageDataPath("/changelog"))).json();
  expect(changelog.pageData.markdownUrl).toBe("/changelog.md");
  expect(changelog.head).toContainEqual({
    tag: "link",
    attrs: { rel: "alternate", type: "text/markdown", href: "/changelog.md" },
  });
  const { paths } = await site.build();
  expect(paths).toContain("/changelog.md");
  expect(paths.filter((path) => path.startsWith("/releases"))).toEqual([]);

  expect(await (await site("/releases/2.0.md")).text()).toBe(
    "# Release 2.0\n\nRequested at /releases/2.0.md.\n",
  );
  const release: PageContent = await (await site(toPageDataPath("/releases/2.0"))).json();
  expect(release.pageData.markdownUrl).toBe("/releases/2.0.md");
  calls.length = 0;
  expect((await site("/releases/3.0.md")).status).toBe(404);
  expect(calls).toEqual([]);
  expect(await (await site("/guide/install.md")).text()).toContain("# Install");

  const plain: PageContent = await (await site(toPageDataPath("/plain"))).json();
  expect(plain.pageData.markdownUrl).toBeUndefined();
  expect((await site("/plain.md")).status).toBe(404);
  const missing: PageContent = await (await site(toPageDataPath("/404"))).json();
  expect(missing.pageData.markdownUrl).toBeUndefined();
});

test("a catch-all page route has the Markdown of its pages beside the content pages", async () => {
  const slugOf = (params: { slug: string[] }) => params.slug.join("/");
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins(
      {
        name: "wiki",
        routes({ createView }) {
          createView({
            path: "/wiki/[...slug]",
            staticParams: [{ slug: ["a", "b"] }],
            data: ({ params }) => ({ title: slugOf(params) }),
            view: () => ({ type: "wiki", props: {} }),
            markdown: ({ params }) => `Of ${slugOf(params)}.`,
          });
          createView({
            path: "/[...slug]",
            render: "dynamic",
            data: ({ params }) => (slugOf(params) === "x/y" ? { title: "X" } : undefined),
            view: () => ({ type: "any", props: {} }),
            markdown: () => "Anywhere.",
          });
        },
      },
      recommendedPreset(),
    ),
  );
  expect(await (await site("/wiki/a/b.md")).text()).toBe("# a/b\n\nOf a/b.\n");
  expect((await site("/wiki/c.md")).status).toBe(404);
  expect(await (await site("/x/y.md")).text()).toBe("# X\n\nAnywhere.\n");
  expect(await (await site("/guide/install.md")).text()).toContain("# Install");
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/wiki/a/b.md", "/index.md", "/guide/install.md"]),
  );
});

test("a custom page whose component has a Markdown form has the Markdown of the form, with the props of the page", async () => {
  const form = async ({ props, page, slots }: MarkdownContext) =>
    `Posts: ${(props.posts as string[]).join(", ")} at ${page.url}${(await slots.default?.()) ?? ""}`;
  const pages: CustomPageInput[] = [
    {
      file: "src/pages/blog.vue",
      path: "/blog",
      options: () => ({
        data: { title: "Blog" },
        props: { posts: ["a", "b"] },
        [FORM]: async () => form,
      }),
    },
  ];
  const site = serve(createSite(collection.toSource()).plugins(recommendedPreset()), { pages });
  expect(await (await site("/blog.md")).text()).toBe("# Blog\n\nPosts: a, b at /blog\n");
  expect((await site.build()).paths).toContain("/blog.md");
});

test("a custom page whose `markdown` isn't a function fails the build, naming its file", async () => {
  const pages: CustomPageInput[] = [
    {
      file: "src/pages/blog.vue",
      path: "/blog",
      options: () => ({ data: { title: "Blog" }, [FORM]: async () => "Blog" }),
    },
  ];
  const site = serve(createSite(collection.toSource()).plugins(recommendedPreset()), { pages });
  await expect(site.build()).rejects.toThrow(
    'The custom page "src/pages/blog.vue" has a `markdown` option that isn\'t a function',
  );
});

test("an error inside the Markdown form of a custom page fails the build, naming the page", async () => {
  const valued = ({ component }: MarkdownContext) =>
    component({ name: "Valued", markdown: "Text." } as never);
  const pages: CustomPageInput[] = [
    {
      file: "src/pages/blog.vue",
      path: "/blog",
      options: () => ({ data: { title: "Blog" }, [FORM]: async () => valued }),
    },
  ];
  const site = serve(createSite(collection.toSource()).plugins(recommendedPreset()), { pages });
  await expect(site.build()).rejects.toThrow(
    'The custom page "src/pages/blog.vue" has a Markdown form that fails for "/blog": The component <Valued> has a `markdown` option that isn\'t a function',
  );
});

test("a Markdown form reads the request of its page and the data routes of the site, with the request for one that renders on demand", async () => {
  const form = async ({ dataRoute, page }: MarkdownContext) =>
    JSON.stringify([
      page.request?.headers.get("x-reader"),
      await dataRoute("/api/static.json"),
      await dataRoute("/api/dynamic.json"),
      await dataRoute("/api/missing.json"),
    ]);
  const pages: CustomPageInput[] = [
    {
      file: "src/pages/data.vue",
      path: "/data",
      options: () => ({ data: { title: "Data" }, render: "dynamic", [FORM]: async () => form }),
    },
  ];
  const site = serve(
    createSite(collection.toSource()).plugins(
      {
        name: "routes",
        routes({ createDataRoute }) {
          createDataRoute({
            path: "/api/static.json",
            load: ({ request }) => ({ static: true, request: request !== undefined }),
          });
          createDataRoute({
            path: "/api/dynamic.json",
            render: "dynamic",
            load: ({ request }) => ({ reader: request?.headers.get("x-reader") }),
          });
        },
      },
      recommendedPreset(),
    ),
    { pages },
  );
  const response = await site("/data.md", { headers: { "x-reader": "ada" } });
  expect(await response.text()).toBe(
    `# Data\n\n${JSON.stringify(["ada", { static: true, request: false }, { reader: "ada" }, null])}\n`,
  );
});

test("a data route made from the Markdown of every page and the Markdown of a page are the same in any order of the requests", async () => {
  const files = filesOf({ "a.md": { title: "A" }, "b.md": { title: "B" } });
  const texts = ["## Intro [#intro]\n\nText of a.md\n", "## Intro [#intro]\n\nText of b.md\n"];
  const serveTexts = () =>
    serve(
      createSite(collectionFrom(files).toSource()).plugins(llmsPlugin(), {
        name: "texts",
        routes({ createDataRoute }) {
          createDataRoute({
            path: "/texts.json",
            load: () => Promise.all(this.getPages().map((page) => this.getPageText(page))),
          });
        },
      }),
    );

  const first = serveTexts();
  expect(await (await first("/a.md")).text()).toBe(`# A\n\n${texts[0]}`);
  expect(await (await first("/texts.json")).json()).toEqual(texts);

  const second = serveTexts();
  expect(await (await second("/texts.json")).json()).toEqual(texts);
  expect(await (await second("/a.md")).text()).toBe(`# A\n\n${texts[0]}`);

  const third = serveTexts();
  const [route, page] = await Promise.all([third("/texts.json"), third("/a.md")]);
  expect(await route.json()).toEqual(texts);
  expect(await page.text()).toBe(`# A\n\n${texts[0]}`);
});

test("the outputs of a page render once per start of the site, unless a data route they read reads the request", async () => {
  const files = filesOf({
    "plain.md": { title: "Plain" },
    "reader.md": { title: "Reader" },
    "version.md": { title: "Version" },
  });
  const renders = { plain: 0, reader: 0, version: 0 };
  const Reader = {
    render: () => null,
    markdown: async ({ dataRoute }: MarkdownContext) =>
      `Read by ${((await dataRoute("/api/reader.json")) as { reader: string }).reader}`,
  };
  const plain = {
    default: () => null,
    outputs: () => {
      renders.plain++;
      return h(MdRoot, null, () => [h("p", "Text.")]);
    },
  };
  const reader = {
    default: () => null,
    outputs: () => {
      renders.reader++;
      return h(MdRoot, null, () => [h(MdComponent, { _md: Reader, _r: {}, _name: "Reader" })]);
    },
  };
  const Version = {
    render: () => null,
    markdown: async ({ dataRoute }: MarkdownContext) =>
      `Version ${((await dataRoute("/api/version.json")) as { version: number }).version}`,
  };
  const version = {
    default: () => null,
    outputs: () => {
      renders.version++;
      return h(MdRoot, null, () => [h(MdComponent, { _md: Version, _r: {}, _name: "Version" })]);
    },
  };
  files.pages.load["./plain.md"] = async () => plain;
  files.pages.load["./reader.md"] = async () => reader;
  files.pages.load["./version.md"] = async () => version;
  const site = serve(
    createSite(collectionFrom(files).toSource()).plugins(llmsPlugin(), {
      name: "reader",
      routes({ createDataRoute }) {
        createDataRoute({
          path: "/api/reader.json",
          render: "dynamic",
          load: ({ request }) => ({ reader: request?.headers.get("x-reader") }),
        });
        createDataRoute({
          path: "/api/version.json",
          render: "dynamic",
          load: () => ({ version: 2 }),
        });
      },
    }),
  );
  for (const reader of ["ada", "grace"]) {
    const headers = { "x-reader": reader };
    expect(await (await site("/plain.md", { headers })).text()).toBe("# Plain\n\nText.\n");
    expect(await (await site("/reader.md", { headers })).text()).toBe(
      `# Reader\n\nRead by ${reader}\n`,
    );
    expect(await (await site("/version.md", { headers })).text()).toBe("# Version\n\nVersion 2\n");
  }
  expect(renders).toEqual({ plain: 1, reader: 2, version: 1 });
});

test("the Markdown of each language is at its prefix, and `llms.txt` of a language lists its own pages", async () => {
  const site = i18nSite("default-locale");
  expect(await (await site("/cn/guide/install.md")).text()).toBe(
    "# 安装\n\n## Intro [#intro]\n\nText of guide/install.cn.mdx\n",
  );
  expect(await (await site("/cn.md")).text()).toContain("# 主页");
  const content: PageContent = await (await site(toPageDataPath("/cn"))).json();
  expect(content.pageData.markdownUrl).toBe("/cn.md");
  expect(await (await site("/cn/guide/english-only.md")).text()).toContain("# English only");
  const llms = await (await site("/cn/llms.txt")).text();
  expect(llms).toContain("[安装](https://example.com/cn/guide/install.md)");
  expect(llms).not.toContain("english-only");
  expect(await (await site("/llms.txt")).text()).toContain(
    "[English only](https://example.com/guide/english-only.md)",
  );
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/cn.md", "/cn/guide/install.md", "/index.md", "/cn/llms-full.txt"]),
  );
});

test("the Markdown of the pages with a base path: the links have it, the page data doesn't", async () => {
  const site = serve(createSite(collection.toSource()).plugins(recommendedPreset()), {
    base: "/docs/",
  });
  const content: PageContent = await (
    await site(`/docs${toPageDataPath("/guide/install")}`)
  ).json();
  expect(content.pageData.markdownUrl).toBe("/guide/install.md");
  expect(content.head).toContainEqual({
    tag: "link",
    attrs: { rel: "alternate", type: "text/markdown", href: "/docs/guide/install.md" },
  });
  expect(await (await site("/docs/guide/install.md")).text()).toContain("# Install");
  expect(await (await site("/docs/llms.txt")).text()).toContain(
    "[Install](/docs/guide/install.md)",
  );
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/docs/index.md", "/docs/guide/install.md", "/docs/llms.txt"]),
  );
});

test("the Markdown of a page follows how the page renders: a static output generates it", async () => {
  const files = noteFiles();
  const output = serve(
    createSite({ files: () => files }).plugins(notesPlugin, recommendedPreset()),
    {
      static: true,
    },
  );
  const { paths } = await output.build();
  expect(paths).toEqual(expect.arrayContaining(["/index.md", "/first.md", "/llms-full.txt"]));
  expect(await (await output.prerenderer("/first.md")).text()).toBe("# First\n\nThe first note\n");

  const ruled = serve(createSite(collection.toSource()).plugins(recommendedPreset()), {
    routeRules: { "/guide/install": { prerender: false } },
  });
  expect((await ruled.build()).paths).not.toContain("/guide/install.md");
  expect(await (await ruled("/guide/install.md")).text()).toContain("# Install");
});
