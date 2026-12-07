import type { Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { afterEach, expect, test, vi } from "vitest";
import type { LinearClient, LinearDocument } from "@linear/sdk";
import { createSite, recommendedPreset, type SourceFile } from "vuesho/config";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createLinear, linearPlugin, type CreateLinearOptions } from "../src";
import type { LinearDocumentNode, LinearPageData } from "../src/source";
import { createClient, doc } from "./fixtures";

afterEach(() => vi.unstubAllGlobals());

const overview = `# Overview

Read https://linear.app/acme/document/install-b00000000000 and [the options](https://linear.app/acme/document/configure-c00000000000#options), not https://linear.app/acme/document/secret-z00000000000.

![Diagram](https://uploads.linear.app/org/file-1/upload-1)

[spec.pdf](https://uploads.linear.app/org/file-2/upload-2)

+++ Advanced **setup**

## Hidden

Collapsed text

+++

+++ Troubleshooting

Restart it

+++

Last paragraph`;

const documents = [
  doc("a", "Getting Started", { sortOrder: 2 }),
  doc("b", "Install", {
    parentDocument: { id: "a" },
    subDocumentSortOrder: 1,
    content: "Back to https://linear.app/acme/document/overview-d00000000000",
  }),
  doc("c", "Configure", { parentDocument: { id: "a" }, subDocumentSortOrder: 0 }),
  doc("d", "Overview", { sortOrder: 1, icon: "📘", content: overview }),
  doc("e", "Overview", { sortOrder: 3, icon: "Document" }),
  doc("f", "Orphan Page", { parentDocument: { id: "private" }, sortOrder: 4 }),
];

const filter = { project: { id: { eq: "docs" } } };

const listFiles = (client: LinearClient, documentFilter: LinearDocument.DocumentFilter) =>
  (
    createLinear({ client }).source({ filter: documentFilter }).files as () => Promise<
      SourceFile<{ pageData: LinearPageData; metaData: { pages: string[] } }>[]
    >
  )();

function siteOf(
  docs: LinearDocumentNode[] = documents,
  options: Partial<CreateLinearOptions> & { staleTime?: number; base?: string } = {},
) {
  const { staleTime, base, ...rest } = options;
  const fake = createClient(docs, {
    signed: (content) => content.replaceAll(/(upload-\d)/g, "$1?signature=abc"),
  });
  const linear = createLinear({ client: fake.client, highlighter: false, ...rest });
  const site = createSite(linear.source({ filter, staleTime })).plugins(
    linearPlugin(),
    recommendedPreset(),
  );
  return { ...fake, linear, site, get: serve(site, { base }) };
}

const htmlOf = async (get: ReturnType<typeof siteOf>["get"], path: string) =>
  toHtml(((await fetchContent(get, path)).body as { props: { tree: Root } }).props.tree);

test("the source pages through the documents that the filter matches, with the documents under them", async () => {
  const fake = createClient(documents, { pageSize: 4 });
  await listFiles(fake.client, filter);

  const or: object[] = [filter];
  for (let depth = 1; depth < 5; depth++) or.push({ parentDocument: or[depth - 1] });
  expect(fake.rawRequest.mock.calls.map((call) => call[1])).toEqual([
    { filter: { or }, after: undefined },
    { filter: { or }, after: "4" },
  ]);
});

test("a document with sub-documents is a folder, in the order of Linear", async () => {
  const fake = createClient(documents);
  const files = await listFiles(fake.client, filter);
  expect(
    files.map((file) => [file.path, file.type === "meta" ? file.data.pages : file.data.title]),
  ).toEqual([
    ["overview.md", "Overview"],
    ["getting-started/index.md", "Getting Started"],
    ["getting-started/configure.md", "Configure"],
    ["getting-started/install.md", "Install"],
    ["getting-started/meta.json", ["configure", "install"]],
    ["overview-e00000000000.md", "Overview"],
    ["orphan-page.md", "Orphan Page"],
    ["meta.json", ["overview", "getting-started", "overview-e00000000000", "orphan-page"]],
  ]);
});

test("a page is named apart from its siblings and from the index of its folder", async () => {
  const fake = createClient([
    doc("a", "Guide"),
    doc("b", "Index", { parentDocument: { id: "a" } }),
    doc("c", "FAQ e00000000000", { sortOrder: 1 }),
    doc("d", "FAQ", { sortOrder: 2 }),
    doc("e", "FAQ", { sortOrder: 3 }),
    doc("g", "", { sortOrder: 4 }),
  ]);
  const files = await listFiles(fake.client, {});
  expect(files.map((file) => file.path)).toEqual([
    "guide/index.md",
    "guide/index-b00000000000.md",
    "guide/meta.json",
    "faq-e00000000000.md",
    "faq.md",
    "faq-e00000000000-e00000000000.md",
    "g00000000000.md",
    "meta.json",
  ]);
});

test("a page has the title and the emoji of its document, and its dates", async () => {
  const { get } = siteOf();
  const content = await fetchContent(get, "/overview");
  expect(content.data).toEqual({
    title: "Overview",
    icon: "📘",
    linear: {
      slugId: "d00000000000",
      url: "https://linear.app/acme/document/overview-d00000000000",
    },
  });
  expect(content.pageData.lastModified).toBe("2026-12-02T00:00:00.000Z");
  expect((await fetchContent(get, "/overview-e00000000000")).data).not.toHaveProperty("icon");
  expect((await get.context()).getLoader().getPageTree().children).toMatchObject([
    { type: "page", name: "Overview", url: "/overview" },
    { type: "folder", name: "Getting Started", index: { url: "/getting-started" } },
    { type: "page", url: "/overview-e00000000000" },
    { type: "page", url: "/orphan-page" },
  ]);
});

test("links to published documents lead to their pages, and a mention shows the title", async () => {
  const { get } = siteOf();
  const html = await htmlOf(get, "/overview");
  expect(html).toContain('<a href="/getting-started/install">Install</a>');
  expect(html).toContain('<a href="/getting-started/configure#options">the options</a>');
  expect(html).toContain(
    '<a href="https://linear.app/acme/document/secret-z00000000000">https://linear.app/acme/document/secret-z00000000000</a>',
  );
  expect(await htmlOf(get, "/getting-started/install")).toContain(
    '<a href="/overview">Overview</a>',
  );
});

test("uploads lead to the file route, an image with the base path and a link without, which its component adds", async () => {
  const { get } = siteOf(documents, { base: "/docs/" });
  const html = await htmlOf(get, "/overview");
  expect(html).toContain('<img src="/docs/linear-files/org/file-1/upload-1" alt="Diagram">');
  expect(html).toContain('<a href="/linear-files/org/file-2/upload-2">spec.pdf</a>');
});

test("collapsible sections in a row are one group of accordions, with their titles in the search data", async () => {
  const { get } = siteOf();
  const html = (await htmlOf(get, "/overview")).replaceAll("\n", "");
  expect(html).toContain(
    '<linear-accordions><linear-accordion title="Advanced setup"><h2 id="hidden">Hidden</h2><p>Collapsed text</p></linear-accordion><linear-accordion title="Troubleshooting"><p>Restart it</p></linear-accordion></linear-accordions><p>Last paragraph</p>',
  );
  expect(html).not.toContain("+++");

  const content = await fetchContent(get, "/overview");
  expect(content.toc).toMatchObject([
    { url: "#overview", depth: 1 },
    { url: "#hidden", depth: 2 },
  ]);
  expect(await get.search("Advanced")).toContainEqual(
    expect.objectContaining({ type: "text", content: "Advanced setup", url: "/overview#overview" }),
  );
});

test("a section holds another, and the sections left open end with the document", async () => {
  const { get } = siteOf([
    doc("a", "Nested", { content: "+++ Outer\n\n+++ Inner\n\nText\n\n+++\n\nAfter" }),
  ]);
  const html = (await htmlOf(get, "/nested")).replaceAll("\n", "");
  expect(html).toBe(
    '<linear-accordions><linear-accordion title="Outer"><linear-accordions><linear-accordion title="Inner"><p>Text</p></linear-accordion></linear-accordions><p>After</p></linear-accordion></linear-accordions>',
  );
});

test("code blocks are highlighted with the site's highlighter, or plain with `highlighter: false`", async () => {
  const code = [doc("a", "Code", { content: '```ts title="app.ts"\nconst a = 1;\n```' })];
  const highlighted = await htmlOf(siteOf(code, { highlighter: undefined }).get, "/code");
  expect(highlighted).toContain('<span class="line">');
  expect(highlighted).toContain('title="app.ts"');
  expect(await htmlOf(siteOf(code).get, "/code")).toBe(
    '<pre><code class="language-ts">const a = 1;\n</code></pre>\n',
  );
});

test("the Markdown of a page is the content of its document", async () => {
  const { get } = siteOf();
  expect(await (await get("/getting-started/install.md")).text()).toContain(
    "Back to https://linear.app/acme/document/overview-d00000000000",
  );
});

test("the file route redirects to signed URLs of the files of published documents on a server", async () => {
  const { get, signingCalls } = siteOf();
  const response = await get("/linear-files/org/file-1/upload-1");
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe(
    "https://uploads.linear.app/org/file-1/upload-1?signature=abc",
  );
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect((await get("/linear-files/org/file-2/upload-2")).headers.get("Location")).toBe(
    "https://uploads.linear.app/org/file-2/upload-2?signature=abc",
  );
  expect(signingCalls()).toEqual([
    [expect.any(String), { id: "d" }, { "public-file-urls-expire-in": "3600" }],
  ]);

  expect((await get("/linear-files/org/secret/upload")).status).toBe(404);
  expect((await get("/linear-files")).status).toBe(404);
  expect(signingCalls()).toHaveLength(1);
});

test("the files of a document are signed again once it changes", async () => {
  const upload = (n: number) => `![File](https://uploads.linear.app/org/file-${n}/upload-${n})`;
  const docs = [doc("a", "Guide", { content: upload(1) })];
  const { get, signingCalls } = siteOf(docs, { staleTime: 0 });
  expect((await get("/linear-files/org/file-1/upload-1")).status).toBe(302);

  docs[0] = {
    ...docs[0]!,
    content: `${upload(1)}\n\n${upload(2)}`,
    updatedAt: "2026-12-03T00:00:00.000Z",
  };
  expect((await get("/linear-files/org/file-2/upload-2")).status).toBe(302);
  expect((await get("/linear-files/org/file-1/upload-1")).status).toBe(302);
  expect(signingCalls()).toHaveLength(2);
});

test("a static build writes the files of the published documents, with the extension of their type, fetching each once", async () => {
  const fetch = vi.fn(
    async (url: string) =>
      new Response(`file of ${url}`, {
        headers: { "Content-Type": url.includes("upload-1") ? "image/png" : "application/pdf" },
      }),
  );
  vi.stubGlobal("fetch", fetch);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fake = createClient(documents, {
    signed: (content) => content.replaceAll(/(upload-\d)/g, "$1?signature=abc"),
  });
  const linear = createLinear({ client: fake.client, highlighter: false });
  const get = serve(createSite(linear.source({ filter })).plugins(linearPlugin()), {
    static: true,
  });
  const { files } = await get.build();

  const text = (file: string) => new TextDecoder().decode(files.get(file) as Uint8Array);
  expect(text("/linear-files/org/file-1/upload-1.png")).toBe(
    "file of https://uploads.linear.app/org/file-1/upload-1?signature=abc",
  );
  expect(text("/linear-files/org/file-2/upload-2.pdf")).toBe(
    "file of https://uploads.linear.app/org/file-2/upload-2?signature=abc",
  );
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  expect(fetch).toHaveBeenCalledTimes(2);

  const html = await htmlOf(get, "/overview");
  expect(html).toContain('<img src="/linear-files/org/file-1/upload-1.png" alt="Diagram">');
  expect(html).toContain('<a href="/linear-files/org/file-2/upload-2.pdf">spec.pdf</a>');
  expect((await get("/linear-files/org/file-1/upload-1.jpg")).status).toBe(404);

  const fetched = fetch.mock.calls.length;
  for (let request = 0; request < 2; request++) {
    expect(await (await get("/linear-files/org/file-1/upload-1.png")).text()).toBe(
      "file of https://uploads.linear.app/org/file-1/upload-1?signature=abc",
    );
  }
  expect(fetch).toHaveBeenCalledTimes(fetched + 1);
});

test("the route of the files is there before a document is", async () => {
  const response = await siteOf([]).get("/linear-files/org/file-1/upload-1");
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("Linear file not found");
});

test("`slugId` gives the URLs that stay when a document is renamed", async () => {
  const fake = createClient(documents);
  const linear = createLinear({ client: fake.client, highlighter: false });
  const get = serve(
    createSite(
      { handbook: linear.source({ filter }) },
      { slugs: (file) => [file.data.linear.slugId] },
    ).plugins(linearPlugin()),
  );
  expect((await fetchContent(get, "/d00000000000")).data.title).toBe("Overview");
  expect(await htmlOf(get, "/d00000000000")).toContain('<a href="/b00000000000">Install</a>');
});

test("`files` sets the route of the files", async () => {
  const { get } = siteOf(documents, { files: { path: "/media/" } });
  expect(await htmlOf(get, "/overview")).toContain('src="/media/org/file-1/upload-1"');
  expect((await get("/media/org/file-1/upload-1")).status).toBe(302);
  expect((await get("/linear-files/org/file-1/upload-1")).status).toBe(404);
});
