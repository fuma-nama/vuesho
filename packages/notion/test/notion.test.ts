import { afterEach, expect, test, vi } from "vitest";
import { createSite, llmsPlugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createNotion, notionPlugin, type NotionBodyProps } from "../src";
import type { NotionAssetBlock, NotionBlock } from "../src/blocks";
import { createNotionFileUrlResolver } from "../src/file-url";
import { blocksToMarkdown } from "../src/markdown";
import {
  block,
  dataSourceId,
  fakeNotion,
  imageId,
  installId,
  introId,
  page,
  richText,
  type FakeNotion,
} from "./fixtures/notion";

const id = (value: string) => value.replaceAll("-", "");

afterEach(() => vi.unstubAllGlobals());

function siteOf(fake = fakeNotion(), options: { staleTime?: number; static?: boolean } = {}) {
  const notion = createNotion({ client: fake.client, dataSourceId });
  const app = createSite(notion.source({ staleTime: options.staleTime })).plugins(
    notionPlugin(),
    llmsPlugin(),
  );
  return { fake, notion, get: serve(app, { static: options.static }) };
}

test("two pages with the same slug fail the read of the source, naming them", async () => {
  const fake = fakeNotion();
  fake.pages.push(page("88888888-8888-4888-8888-888888888888", "Again", "intro"));
  await expect(siteOf(fake).get("/")).rejects.toThrow(
    'Pages "22222222-2222-4222-8222-222222222222" and "88888888-8888-4888-8888-888888888888" resolve to the same virtual path: intro.md',
  );
});

test("a path of `generatePath` outside the source fails the read, naming it", async () => {
  const fake = fakeNotion();
  const notion = createNotion({ client: fake.client, dataSourceId });
  const source = notion.source({ generatePath: () => "../intro.md" });
  const get = serve(createSite(source).plugins(notionPlugin()));
  await expect(get("/")).rejects.toThrow("Invalid virtual path: ../intro.md");
});

test("`baseDir` puts the pages under a folder, and a link between them leads to its page there", async () => {
  const fake = fakeNotion();
  const notion = createNotion({ client: fake.client, dataSourceId });
  const get = serve(createSite(notion.source({ baseDir: "docs" })).plugins(notionPlugin()));
  const content = await fetchContent(get, "/docs/intro");
  const props = (content.body as { props: NotionBodyProps }).props;
  expect(props.pages).toEqual({
    [id(installId)]: { url: "/docs/guide/install", title: "Install" },
  });
});

test("inline code keeps its backticks in the Markdown, and its `|` in a cell of a table", () => {
  const row = (...cells: ReturnType<typeof richText>[]) => ({
    id: "r",
    type: "table_row",
    table_row: { cells: cells.map((cell) => [cell]) },
  });
  const table = {
    id: "t",
    type: "table",
    table: { table_width: 2, has_column_header: true, has_row_header: false },
    children: [
      row(richText("Mode"), richText("Values")),
      row(richText("a`b", { code: true }), richText('"a" | "b"', { code: true })),
    ],
  } as unknown as NotionBlock;
  expect(blocksToMarkdown([table], {}, (path) => path)).toBe(
    [
      "| Mode    | Values       |",
      "| ------- | ------------ |",
      '| ``a`b`` | `"a" \\| "b"` |',
    ].join("\n"),
  );
});

test("a page gives its table of contents, its search records and its Markdown", async () => {
  const { get } = siteOf();
  expect((await fetchContent(get, "/intro")).toc).toEqual([
    { title: "Overview", url: "#aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", depth: 2 },
    { title: "Details", url: "#bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", depth: 3 },
  ]);
  // the text of a toggle, which the page hides, is found under its heading
  const ctx = await get.context();
  const intro = ctx.getPages().find((page: { url: string }) => page.url === "/intro")!;
  expect((await ctx.getPageStructuredData(intro))?.contents).toContainEqual({
    heading: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    content: "Hidden text",
  });
  expect(await (await get("/intro.md")).text()).toBe(
    [
      "# Introduction",
      "",
      "About Introduction",
      "",
      "## Overview",
      "",
      "Read [the install guide](/guide/install), [**Vue**](https://vuejs.org) and `code` in blue.",
      "",
      "- First",
      "- Second",
      "",
      "1. One",
      "",
      "- [x] Done",
      "",
      "> Quoted",
      "",
      "> ⚠️ Careful",
      "",
      "More",
      "",
      "Hidden text",
      "",
      "### Details",
      "",
      "```typescript",
      "const answer: number = 42;",
      "```",
      "",
      `![A diagram](/notion-files/${id(introId)}/${id(imageId)}/image.png)`,
      "",
      "| Name | Value |",
      "| ---- | ----- |",
      "| Mode | Fast  |",
      "",
      "---",
      "",
      "$$",
      "e = mc^2",
      "$$",
      "",
      "**npm**",
      "",
      "npm i vuesho",
      "",
      "[https://vuejs.org/guide](https://vuejs.org/guide)",
      "",
      "[Install](/guide/install)",
      "",
      "Weekly sync",
      "",
    ].join("\n"),
  );
});

test("on a site with a base path, the Markdown links to the pages and the files of the site with it", async () => {
  const notion = createNotion({ client: fakeNotion().client, dataSourceId });
  const site = createSite(notion.source()).plugins(notionPlugin(), llmsPlugin());
  const text = await (await serve(site, { base: "/docs/" })("/docs/intro.md")).text();
  expect(text).toContain("Read [the install guide](/docs/guide/install),");
  expect(text).toContain(
    `![A diagram](/docs/notion-files/${id(introId)}/${id(imageId)}/image.png)`,
  );
  expect(text).toContain("\n[Install](/docs/guide/install)\n");
});

test("the children of a block are read page by page, without the blocks in the trash", async () => {
  const fake = fakeNotion();
  const all = fake.blocks[introId]!;
  const children = [...all, { ...all[0]!, id: "trashed", in_trash: true }];
  fake.blocks[introId] = children;
  const list = fake.client.blocks.children.list;
  fake.client.blocks.children.list = (async (args) => {
    if (args.block_id !== introId) return list(args);
    const start = Number(args.start_cursor ?? 0);
    const next = start + 5 < children.length ? String(start + 5) : null;
    return { results: children.slice(start, start + 5), has_more: !!next, next_cursor: next };
  }) as typeof list;
  const blocks = await createNotion({ client: fake.client, dataSourceId }).getBlocks(introId);
  expect(blocks.map((block) => block.id)).toEqual(all.map((block) => block.id));
});

test("a page renders on demand with the body of the theme, its table of contents and data", async () => {
  const { get } = siteOf();
  const content = await fetchContent(get, "/intro");
  expect(content.pageData).toMatchObject({
    title: "Introduction",
    description: "About Introduction",
    lastModified: "2026-07-02T00:00:00.000Z",
  });
  expect(content.body).toMatchObject({ type: "notion" });
  const props = (content.body as { props: NotionBodyProps }).props;

  // Who edited a block and when stays on the server.
  expect(Object.keys(props.blocks[0]!)).toEqual(["type", "table_of_contents", "id"]);
  expect(props.pages).toEqual({ [id(installId)]: { url: "/guide/install", title: "Install" } });
  // The server highlights the code.
  expect(Object.values(props.code)[0]!.html).toContain('<span class="line">');
  // The dates of meeting notes are text in the language of the page, so the browser formats nothing.
  expect(props.dates?.["2026-07-01T09:00:00.000Z"]).toBe(
    new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date("2026-07-01T09:00:00.000Z"),
    ),
  );
  // The page data has the fields of a page of Fumadocs, and not the Notion page.
  expect(content.data).toEqual({
    title: "Introduction",
    description: "About Introduction",
    icon: "📘",
  });
});

test("the file route redirects to a new URL of Notion on a server", async () => {
  const { get, fake } = siteOf();
  const response = await get(`/notion-files/${id(introId)}/${id(imageId)}/image.png`);
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toContain("X-Amz-Signature=abc");
  // The URL the source read is still valid, so no request is made for it.
  expect(fake.calls.retrieve).toBe(0);
  // A block of another page is not served.
  expect((await get(`/notion-files/${id(installId)}/${id(imageId)}/image.png`)).status).toBe(404);

  // An expired URL is fetched again.
  const image = fake.blocks[introId]!.find((block) => block.id === imageId) as any;
  image.image.file.expiry_time = "2000-01-01T00:00:00.000Z";
  const other = siteOf(fake).get;
  expect((await other(`/notion-files/${id(introId)}/${id(imageId)}/image.png`)).status).toBe(302);
  expect(fake.calls.retrieve).toBe(1);
});

test("in a static build, the file route gives the file of Notion itself", async () => {
  const fetch = vi.fn(
    async () => new Response("PNG", { headers: { "Content-Type": "image/png" } }),
  );
  vi.stubGlobal("fetch", fetch);
  const { get } = siteOf(fakeNotion(), { static: true });
  const response = await get(`/notion-files/${id(introId)}/${id(imageId)}/image.png`);
  expect(response.headers.get("Content-Type")).toBe("image/png");
  expect(await response.text()).toBe("PNG");
  expect(fetch).toHaveBeenCalledOnce();
});

test("the server reads the data source again after its `staleTime`", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { get, fake } = siteOf(fakeNotion(), { staleTime: 1000 });
    expect((await fetchContent(get, "/intro")).pageData.title).toBe("Introduction");
    const queries = fake.calls.query;

    fake.pages[0] = page(introId, "Welcome", "intro");
    expect((await fetchContent(get, "/intro")).pageData.title).toBe("Introduction");
    vi.advanceTimersByTime(1500);
    expect((await fetchContent(get, "/intro")).pageData.title).toBe("Welcome");
    expect(fake.calls.query).toBe(queries + 1);
  } finally {
    vi.useRealTimers();
  }
});

test("`properties` names the properties of a page, and `data` and the cover add to its data", async () => {
  const fake = fakeNotion();
  fake.pages.splice(0, Infinity, {
    ...page(introId, "", "", {
      cover: { type: "external", external: { url: "https://acme.dev/cover.png" } },
    }),
    properties: {
      Heading: { id: "title", type: "title", title: [richText("Welcome")] },
      Path: { id: "path", type: "rich_text", rich_text: [richText("start/here")] },
      Summary: { id: "summary", type: "rich_text", rich_text: [richText("The first page.")] },
      Tags: {
        id: "tags",
        type: "multi_select",
        multi_select: [{ id: "a", name: "new", color: "default" }],
      },
    },
  } as never);
  const notion = createNotion({ client: fake.client, dataSourceId });
  const get = serve(
    createSite(
      notion.source({
        properties: { title: "Heading", slug: "Path", description: "Summary" },
        data: (page) => ({
          tags:
            page.properties.Tags?.type === "multi_select"
              ? page.properties.Tags.multi_select.map((tag) => tag.name)
              : [],
        }),
      }),
    ).plugins(notionPlugin()),
  );
  expect((await fetchContent(get, "/start/here")).data).toEqual({
    title: "Welcome",
    description: "The first page.",
    icon: "📘",
    cover: "https://acme.dev/cover.png",
    tags: ["new"],
  });
});

test("`highlighter: false` sends the code blocks without highlighting them", async () => {
  const fake = fakeNotion();
  const notion = createNotion({ client: fake.client, dataSourceId, highlighter: false });
  const get = serve(createSite(notion.source()).plugins(notionPlugin()));
  const props = ((await fetchContent(get, "/intro")).body as { props: NotionBodyProps }).props;
  expect(props.code).toEqual({});
});

test("`createNotionFileUrlResolver()` leads the files of blocks rendered elsewhere to the file route", async () => {
  const { get, notion } = siteOf();
  const blocks = await notion.getBlocks(introId);
  const image = blocks.find((block) => block.id === imageId) as NotionAssetBlock;
  const url = createNotionFileUrlResolver({ pageId: introId })(image)!;
  expect(url).toBe(`/notion-files/${id(introId)}/${id(imageId)}/image.png`);
  expect((await get(url)).status).toBe(302);
  expect(createNotionFileUrlResolver({ pageId: introId, path: "/files/" })(image)).toBe(
    `/files/${id(introId)}/${id(imageId)}/image.png`,
  );
  // A file hosted elsewhere keeps its URL.
  const external: NotionAssetBlock = {
    ...image,
    image: { type: "external", external: { url: "https://example.com/a.png" }, caption: [] },
  } as NotionAssetBlock;
  expect(createNotionFileUrlResolver({ pageId: introId })(external)).toBe(
    "https://example.com/a.png",
  );
});

test("a page of a language without a translation links to the pages of its language, and shares the code of its fallback", async () => {
  const notion = createNotion({ client: fakeNotion().client, dataSourceId });
  const site = createSite(notion.source(), {
    i18n: defineI18n({ languages: ["en", "fr"], defaultLanguage: "en" }),
  }).plugins(notionPlugin());
  const ctx = await serve(site).context();
  const bodyOf = async (url: string) => {
    const page = ctx.getPages().find((each) => each.url === url)!;
    return ((await ctx.getPageBody(page)) as { props: NotionBodyProps }).props;
  };
  const [en, fr] = await Promise.all([bodyOf("/en/intro"), bodyOf("/fr/intro")]);
  expect(en.pages).toEqual({ [id(installId)]: { url: "/en/guide/install", title: "Install" } });
  expect(fr.pages).toEqual({ [id(installId)]: { url: "/fr/guide/install", title: "Install" } });
  // The code is highlighted once for the page.
  expect(fr.code).toBe(en.code);
});

const otherSourceId = "99999999-9999-4999-8999-999999999999";
const otherIntroId = "12121212-1212-4121-8121-121212121212";
const otherImageId = "13131313-1313-4131-8131-131313131313";

/** A second data source, whose page has the path of the first one's and an image of its own. */
function otherNotion(): FakeNotion {
  const fake = fakeNotion();
  const parent = {
    type: "data_source_id",
    data_source_id: otherSourceId,
    database_id: otherSourceId,
  };
  fake.pages = [page(otherIntroId, "Other", "intro", { parent } as never)];
  const file = {
    url: "https://prod-files-secure.s3.us-west-2.amazonaws.com/space/other.png?X-Amz-Signature=def",
    expiry_time: "2099-01-01T00:00:00.000Z",
  };
  fake.blocks = {
    [otherIntroId]: [
      block({ id: otherImageId, type: "image", image: { type: "file", file, caption: [] } }),
      block({
        type: "code",
        code: { rich_text: [richText("let a = 1;")], caption: [], language: "javascript" },
      }),
    ],
  };
  return fake;
}

/** The URL of the image of a page, as the body gives it. */
const imageOf = (props: NotionBodyProps, blockId: string) =>
  (props.blocks.find((each) => each.id === blockId) as { image: { file: { url: string } } }).image
    .file.url;

test("one plugin renders the pages of every data source with the options of its own, and one route serves the files of each", async () => {
  const first = fakeNotion();
  const second = otherNotion();
  const site = createSite({
    first: createNotion({ client: first.client, dataSourceId }).source({ baseDir: "first" }),
    second: createNotion({
      client: second.client,
      dataSourceId: otherSourceId,
      highlighter: false,
    }).source({ baseDir: "second" }),
  }).plugins(notionPlugin());
  const get = serve(site);
  const propsOf = async (url: string) =>
    ((await fetchContent(get, url)).body as { props: NotionBodyProps }).props;
  const [one, two] = [await propsOf("/first/intro"), await propsOf("/second/intro")];
  const firstFile = `/notion-files/${id(introId)}/${id(imageId)}/image.png`;
  const secondFile = `/notion-files/${id(otherIntroId)}/${id(otherImageId)}/other.png`;
  expect(imageOf(one, imageId)).toBe(firstFile);
  expect(imageOf(two, otherImageId)).toBe(secondFile);
  // Each data source highlights with its own highlighter.
  expect(Object.keys(one.code)).toHaveLength(1);
  expect(two.code).toEqual({});
  expect((await get(firstFile)).headers.get("Location")).toContain("X-Amz-Signature=abc");
  expect((await get(secondFile)).headers.get("Location")).toContain("X-Amz-Signature=def");
  // A page serves only its own blocks.
  expect((await get(`/notion-files/${id(otherIntroId)}/${id(imageId)}/image.png`)).status).toBe(
    404,
  );

  // A static build writes the files of both.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => new Response(new URL(url).pathname.split("/").pop())),
  );
  const { files } = await serve(site, { static: true }).build();
  const text = (file: string) => new TextDecoder().decode(files.get(file) as Uint8Array);
  expect(text(firstFile)).toBe("image.png");
  expect(text(secondFile)).toBe("other.png");
});

test("`files` of a data source sets the route of its files, or keeps the URLs of Notion", async () => {
  const first = fakeNotion();
  const second = otherNotion();
  const site = createSite({
    first: createNotion({ client: first.client, dataSourceId, files: { path: "/media" } }).source({
      baseDir: "first",
    }),
    second: createNotion({
      client: second.client,
      dataSourceId: otherSourceId,
      files: false,
    }).source({ baseDir: "second" }),
  }).plugins(notionPlugin());
  const get = serve(site);
  const propsOf = async (url: string) =>
    ((await fetchContent(get, url)).body as { props: NotionBodyProps }).props;
  const own = `/media/${id(introId)}/${id(imageId)}/image.png`;
  expect(imageOf(await propsOf("/first/intro"), imageId)).toBe(own);
  expect((await get(own)).status).toBe(302);
  expect(imageOf(await propsOf("/second/intro"), otherImageId)).toContain("X-Amz-Signature=def");
  // The route of one data source serves none of the files of another.
  expect((await get(`/media/${id(otherIntroId)}/${id(otherImageId)}/other.png`)).status).toBe(404);
  expect((await get(`/notion-files/${id(introId)}/${id(imageId)}/image.png`)).status).toBe(404);
});
