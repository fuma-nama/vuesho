import { expect, test, vi } from "vitest";
import { createSite, type Source } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { apiDocumentsPlugin, createAPIDocuments } from "@vuesho/api-docs/server";

/** Documents of an integration, which are lists of names, with a page per name. */
const documentsOf = (input: Record<string, string[]> = { a: ["one", "two"], b: ["three"] }) =>
  createAPIDocuments({
    name: "test",
    kind: "test document",
    input,
    load: async (names) => names as string[],
    entries: (_id, names: string[]) =>
      names.map((name) => ({ type: "item", path: `${name}.md`, info: { title: name } })),
    page: (entry, { id }) => ({ props: { document: id, name: entry.info.title }, meta: {} }),
  });

/** The plugin of the integration, which renders the pages of every source of its documents. */
function pluginOf() {
  const staticData = vi.fn(() => ({ toc: [], structuredData: { headings: [], contents: [] } }));
  const plugin = apiDocumentsPlugin({
    name: "test",
    translations: {},
    data: async (_id, names: string[], pages: { path: string; props: { name: string } }[]) => ({
      names,
      pages: pages.map((page) => [page.path, page.props.name]),
    }),
    staticData,
    text: (props: { name: string }) => props.name,
  });
  return { plugin, staticData };
}

/** A site of the integration, with a Markdown page of its own. */
async function siteOf(
  options: { dynamic?: boolean; static?: boolean; base?: string; i18n?: boolean } = {},
) {
  const documents = documentsOf();
  const site = createSite(
    {
      api: (await (options.dynamic
        ? documents.dynamicSource()
        : documents.staticSource())) as Source,
      docs: {
        files: [{ type: "page", path: "other.md", data: { title: "Other" } }],
      },
    },
    options.i18n
      ? { i18n: defineI18n({ languages: ["en", "ja"], defaultLanguage: "en" }) }
      : undefined,
  ).plugins(pluginOf().plugin, {
    name: "html",
    getPageBody: (page) => (page.type === "docs" ? { html: "<p>Guide</p>" } : undefined),
  });
  return serve(site, { static: options.static, base: options.base });
}

test("each document has a data route under its source, which a build generates, or a dynamic source renders on demand", async () => {
  const get = await siteOf();
  expect(await (await get("/_test/api/a.json")).json()).toEqual({
    names: ["one", "two"],
    pages: [
      ["/one", "one"],
      ["/two", "two"],
    ],
  });
  const { files } = await get.build();
  expect(files.has("/_test/api/a.json")).toBe(true);
  expect(files.has("/_test/api/b.json")).toBe(true);

  const dynamic = await siteOf({ dynamic: true });
  expect((await dynamic("/_test/api/a.json")).status).toBe(200);
  expect((await dynamic("/_test/docs/a.json")).status).toBe(404);
  expect((await dynamic.build()).files.has("/_test/api/a.json")).toBe(false);
  // A static output generates it, like the pages.
  const output = await siteOf({ dynamic: true, static: true });
  expect((await output.build()).files.has("/_test/api/a.json")).toBe(true);
});

test("a page loads the data route of its document, under the base path, and another page none", async () => {
  const get = await siteOf({ base: "/base/" });
  const page = await fetchContent(get, "/one");
  expect(page.body).toEqual({ type: "test", props: { document: "a", name: "one", source: "api" } });
  expect(page.pageData.dataRoutes).toEqual(["/_test/api/a.json"]);
  expect((await fetchContent(get, "/other")).pageData.dataRoutes).toBeUndefined();
  expect((await get("/base/_test/api/a.json")).status).toBe(200);
});

test("the pages are in every language, and the data of a document has their paths without a language", async () => {
  const get = await siteOf({ i18n: true });
  const page = await fetchContent(get, "/ja/one");
  expect(page.pageData.dataRoutes).toEqual(["/_test/api/a.json"]);
  expect(await (await get("/_test/api/a.json")).json()).toMatchObject({
    pages: [
      ["/one", "one"],
      ["/two", "two"],
    ],
  });
});

test("the documents of two sources, which share an ID, each have their data route and their pages", async () => {
  const one = documentsOf({ a: ["one"] });
  const two = documentsOf({ a: ["two"] });
  const get = serve(
    createSite({
      one: (await one.staticSource({ baseDir: "one" })) as Source,
      two: (await two.staticSource({ baseDir: "two" })) as Source,
    }).plugins(pluginOf().plugin),
  );
  const page = await fetchContent(get, "/two/two");
  expect(page.body).toEqual({ type: "test", props: { document: "a", name: "two", source: "two" } });
  expect(page.pageData.dataRoutes).toEqual(["/_test/two/a.json"]);
  expect(await (await get("/_test/one/a.json")).json()).toEqual({
    names: ["one"],
    pages: [["/one/one", "one"]],
  });
  expect(await (await get("/_test/two/a.json")).json()).toEqual({
    names: ["two"],
    pages: [["/two/two", "two"]],
  });
  const { files } = await get.build();
  expect([...files.keys()].filter((file) => file.startsWith("/_test/")).sort()).toEqual([
    "/_test/one/a.json",
    "/_test/two/a.json",
  ]);
});

test("on a site of one source, the data route of a document has no source", async () => {
  const documents = documentsOf();
  const get = serve(
    createSite((await documents.staticSource()) as Source).plugins(pluginOf().plugin),
  );
  const page = await fetchContent(get, "/one");
  expect(page.body).toEqual({ type: "test", props: { document: "a", name: "one" } });
  expect(page.pageData.dataRoutes).toEqual(["/_test/a.json"]);
  expect((await get("/_test/a.json")).status).toBe(200);
  expect((await get.build()).files.has("/_test/a.json")).toBe(true);
});

test("the table of contents and the search data of a page come from one call", async () => {
  const { plugin, staticData } = pluginOf();
  const get = serve(createSite((await documentsOf().staticSource()) as Source).plugins(plugin));
  const ctx = await get.context();
  const [page] = ctx.getPages();
  await ctx.getPageToc(page!);
  await ctx.getPageStructuredData(page!);
  expect(staticData).toHaveBeenCalledOnce();
});
