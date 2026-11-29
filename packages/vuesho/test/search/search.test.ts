import { afterEach, expect, test, vi } from "vitest";
import { defineI18n } from "../../src/i18n/index";
import { recommendedPreset } from "../../src/plugins/preset";
import type { Plugin } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import type { SourceFile, StructuredData } from "../../src/site/types";
import { toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import {
  createIndexRoutes,
  getIndexValues,
  createSearchRootProps,
  toServiceDocument,
  syncIndexes,
  type SearchOptions,
} from "../../src/search/plugin";
import {
  toDocuments,
  type SearchFunction,
  type SearchIndex,
  type SearchQueryOptions,
} from "../../src/search/engine";
import type { SortedResult } from "../../src/search/result";
import { Encoder } from "flexsearch";
import type { ZBSearchPlugin } from "zbsearch";
import { flexsearchPlugin } from "../../src/search/flexsearch";
import flexsearch, {
  createDocument,
  createDocumentSearch,
} from "../../src/search/flexsearch/engine";
import { minisearchPlugin } from "../../src/search/minisearch";
import minisearch, { createIndex, createIndexSearch } from "../../src/search/minisearch/engine";
import { zbsearchPlugin } from "../../src/search/zbsearch";
import zbsearch from "../../src/search/zbsearch/engine";
import { acmeSearchPlugin } from "../fixtures/acme-search/index";
import { setDatabaseModules } from "./zbsearch-database";
import { setIndexModules } from "./minisearch-modules";
import acmeSearch, { type AcmeIndex } from "../fixtures/acme-search/engine";
import { getSearchDialogProps, serve, type ServeOptions } from "@vuesho/testing/serve";

// The modules of `minisearchPlugin()` and `zbsearchPlugin()` are those of the test that sets them.
afterEach(() => {
  setIndexModules(undefined);
  setDatabaseModules(undefined);
});

type Files = SourceFile<{ pageData: { title?: string; description?: string }; metaData: {} }>[];

const files: Files = [
  { type: "page", path: "index.md", data: { title: "Introduction" } },
  {
    type: "page",
    path: "guide/install.md",
    data: { title: "Installation", description: "Set up the package." },
  },
  { type: "page", path: "guide/deploy.md", data: { title: "Deploy" } },
  { type: "page", path: "plugins.md", data: { title: "Plugins" } },
  { type: "meta", path: "guide/meta.json", data: { title: "Guide" } },
];

const structured: Record<string, StructuredData> = {
  "/guide/install": {
    headings: [{ id: "requirements", content: "Requirements" }],
    contents: [
      { heading: "requirements", content: "Node.js 24 or later is required." },
      { content: "Run the install command of your package manager." },
    ],
  },
  "/guide/deploy": {
    headings: [{ id: "static-hosting", content: "Static Hosting" }],
    contents: [{ heading: "static-hosting", content: "Upload the output to any static host." }],
  },
  "/plugins": {
    headings: [{ id: "install-a-plugin", content: "Install a plugin" }],
    contents: [{ heading: "install-a-plugin", content: "Add it to the list." }],
  },
};

/** the headings and text of each page, as a content source gives them */
const content: Plugin = {
  name: "content",
  getPageStructuredData: (page) => structured[page.url],
};

const engines = {
  minisearch: { plugin: minisearchPlugin, client: minisearch },
  flexsearch: { plugin: flexsearchPlugin, client: flexsearch },
  zbsearch: { plugin: zbsearchPlugin, client: zbsearch },
};

/** the theme of the app, built with the plugins of the site */
const theme = { bodies: {} };
const pagesOf = (results: SortedResult[]) =>
  results.filter((result) => result.type === "page").map((result) => result.url);

/** the site with the search plugin of an engine in place of the default one, and the app built with its theme */
function siteOf(plugin: Plugin<any> | Plugin<any>[], options: ServeOptions = {}) {
  return serve(createSite({ files }).plugins(content, plugin), { theme, ...options });
}

/** the props of the dialog of the search plugin of a site in a language, from the site data */
const dialogOf = (get: ReturnType<typeof serve>, lang = "en") => getSearchDialogProps(get, lang);

/** the search of the browser over the index of a static plugin */
async function staticSearch(
  get: ReturnType<typeof serve>,
  client: (index: any) => SearchFunction | Promise<SearchFunction>,
  lang = "en",
): Promise<SearchFunction> {
  const response = await get(`/_vuesho/search/${lang}.json`);
  expect(response.status).toBe(200);
  return client(await response.json());
}

/** the results of the search API of a dynamic plugin */
const fetchResults = async (
  get: ReturnType<typeof serve>,
  query: string,
): Promise<SortedResult[]> => (await get(`/_vuesho/search/en?${query}`)).json();

for (const [name, { plugin, client }] of Object.entries(engines)) {
  test(`${name}: a static index the browser searches, with headings, texts and breadcrumbs`, async () => {
    const get = siteOf(plugin());
    expect(await dialogOf(get)).toEqual({ type: "static" });
    // the build generates the index, and there is no API
    expect((await get.build()).paths).toContain("/_vuesho/search/en.json");
    expect((await get("/_vuesho/search/en")).status).toBe(404);

    const search = await staticSearch(get, client);
    const results = await search("requirements", {});
    expect(results[0]).toEqual({
      id: "/guide/install",
      url: "/guide/install",
      type: "page",
      content: "Installation",
      breadcrumbs: ["Guide"],
    });
    expect(results).toContainEqual(
      expect.objectContaining({ type: "heading", url: "/guide/install#requirements" }),
    );
    expect(pagesOf(await search("static host", {}))[0]).toBe("/guide/deploy");
    expect(await search("zzzz", {})).toEqual([]);
  });

  test(`${name}: on demand, the server searches, with the results of the browser`, async () => {
    const get = siteOf(plugin({ render: "dynamic" }));
    // a path of the site, which the dialog requests with the base path
    expect(await dialogOf(get)).toEqual({ type: "fetch" });
    expect((await get("/_vuesho/search/en.json")).status).toBe(404);

    const browser = await staticSearch(siteOf(plugin()), client);
    expect(await fetchResults(get, "query=requirements")).toEqual(
      await browser("requirements", {}),
    );
    expect(await (await get("/_vuesho/search/en")).json()).toEqual([]);
    expect(await fetchResults(get, "query=install&limit=1")).toHaveLength(1);
  });

  test(`${name}: tags from buildIndex filter the results, in the browser and on the server`, async () => {
    const options = {
      buildIndex: (page: { url: string; data: { title?: string } }) => ({
        id: page.url,
        url: page.url,
        title: page.data.title ?? page.url,
        structuredData: structured[page.url] ?? { headings: [], contents: [] },
        tag: page.url.startsWith("/guide") ? "guide" : "reference",
      }),
      tags: [
        { name: "Guide", value: "guide" },
        { name: "Reference", value: "reference" },
      ],
      defaultTag: "guide",
    };
    const get = siteOf(plugin(options));
    expect(await dialogOf(get)).toMatchObject({
      tags: options.tags,
      defaultTag: "guide",
    });
    const search = await staticSearch(get, client);
    expect(pagesOf(await search("install", { tag: ["guide"] }))).toEqual(["/guide/install"]);
    expect(pagesOf(await search("install", { tag: ["reference"] }))).toEqual(["/plugins"]);
    expect(pagesOf(await search("install", {})).toSorted()).toEqual(["/guide/install", "/plugins"]);

    const server = siteOf(plugin({ ...options, render: "dynamic" }));
    expect(pagesOf(await fetchResults(server, "query=install&tag=reference"))).toEqual([
      "/plugins",
    ]);
  });
}

test("a site with only its pages finds the words of Chinese and Japanese, in the browser and on the server", async () => {
  // Pages in Chinese and Japanese, which have no spaces between words, on a site of the default language, English,
  // with the recommended preset and no search options.
  const cjk: Files = [
    { type: "page", path: "deploy.md", data: { title: "部署静态网站" } },
    { type: "page", path: "build.md", data: { title: "静的ビルド" } },
    { type: "page", path: "search.md", data: { title: "検索" } },
  ];
  const text: Plugin = {
    name: "text",
    getPageStructuredData: (page) =>
      page.url === "/build"
        ? { headings: [], contents: [{ content: "出力をホストに置きます。" }] }
        : undefined,
  };
  // a list of files is a static source, whose index the browser searches, and a function of them a dynamic one, whose
  // pages the server searches
  const site = (input: Files | (() => Files)) =>
    serve(createSite({ files: input as never }).plugins(text, recommendedPreset()), { theme });
  const browser = await staticSearch(site(cjk), minisearch);
  const server = site(() => cjk);
  expect(await dialogOf(server)).toEqual({ type: "fetch" });
  for (const [query, page] of [
    ["静态", "/deploy"],
    ["网站", "/deploy"],
    ["静的", "/build"],
    ["ホスト", "/build"],
  ]) {
    expect(pagesOf(await browser(query!, {}))).toEqual([page]);
    expect(pagesOf(await fetchResults(server, `query=${encodeURIComponent(query!)}`))).toEqual([
      page,
    ]);
  }
});

test("of two search plugins, the later one wins: its index routes, its dialog and its options", async () => {
  const get = serve(
    createSite({ files }).plugins(
      content,
      flexsearchPlugin({ delayMs: 1 }),
      zbsearchPlugin({ delayMs: 2 }),
    ),
    { theme },
  );
  expect((await get("/")).status).toBe(200);
  const data: SiteData = await (await get(toSiteDataPath("en"))).json();
  expect(data.rootProps).toMatchObject({ search: { options: { delayMs: 2 } } });
});

/** the pages of two languages, each tagged by its folder */
const i18nFiles: Files = [
  { type: "page", path: "guide/install.md", data: { title: "Install" } },
  { type: "page", path: "guide/deploy.md", data: { title: "Deploy the site" } },
  { type: "page", path: "reference/install.md", data: { title: "Install options" } },
  { type: "page", path: "guide/install.cn.md", data: { title: "安装 install" } },
];
const tagged = {
  buildIndex: (page: { url: string; data: { title?: string } }) => ({
    id: page.url,
    url: page.url,
    title: page.data.title ?? page.url,
    structuredData: { headings: [], contents: [] },
    tag: page.url.split("/")[2],
  }),
};

/**
 * The search of a site in two languages with the plugin of an engine, as its dialog searches: `client`, the module of
 * the engine, over the index of a static plugin, or the API of a dynamic one
 */
function searcherOf(
  plugin: Plugin<any> | Plugin<any>[],
  client?: (index: any) => SearchFunction | Promise<SearchFunction>,
  input: Files | (() => Files) = i18nFiles,
) {
  const get = serve(
    // a list of files is a static source, a function of them a dynamic one
    createSite(
      { files: input as never },
      { i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }) },
    ).plugins(plugin),
    { theme },
  );
  return async (
    query: string,
    { lang = "en", ...options }: SearchQueryOptions & { lang?: string } = {},
  ): Promise<SortedResult[]> => {
    if (client) return (await staticSearch(get, client, lang))(query, options);
    const params = new URLSearchParams({ query });
    if (options.tag) params.set("tag", options.tag.join(","));
    if (options.limit) params.set("limit", String(options.limit));
    const response = await get(`/_vuesho/search/${lang}?${params}`);
    expect(response.status).toBe(200);
    return response.json();
  };
}

for (const [name, { plugin, client }] of Object.entries(engines)) {
  for (const render of ["static", "dynamic"] as const) {
    test(`${name}, ${render}: each language has its search, by tag and with a limit`, async () => {
      const find = searcherOf(
        plugin({ ...tagged, render }),
        render === "static" ? client : undefined,
      );
      expect(pagesOf(await find("install")).toSorted()).toEqual([
        "/en/guide/install",
        "/en/reference/install",
      ]);
      // a page without a translation shows in the fallback language, at its URL in the language
      expect(pagesOf(await find("install", { lang: "cn" })).toSorted()).toEqual([
        "/cn/guide/install",
        "/cn/reference/install",
      ]);
      expect(pagesOf(await find("安装", { lang: "cn" }))).toEqual(["/cn/guide/install"]);
      expect(await find("安装")).toEqual([]);
      expect(pagesOf(await find("install", { tag: ["reference"] }))).toEqual([
        "/en/reference/install",
      ]);
      expect(await find("install", { limit: 1 })).toHaveLength(1);
      expect(await find("  ")).toEqual([]);
    });
  }
}

test("the results of FlexSearch stop at the limit, also when they are texts of several pages", async () => {
  const page = (url: string): SearchIndex => ({
    id: url,
    url,
    title: url,
    structuredData: { headings: [], contents: [{ content: "a kiwi grows here" }] },
  });
  const document = createDocument();
  for (const [key, doc] of toDocuments([page("/a"), page("/b")]).entries()) document.add(key, doc);
  const search = createDocumentSearch(document);
  expect(await search("kiwi", {})).toHaveLength(4);
  expect(await search("kiwi", { limit: 1 })).toHaveLength(1);
});

test("a search on the server reads the content of the request: a new loader builds the engine again", async () => {
  const input = [...i18nFiles];
  let indexed = 0;
  const plugin = zbsearchPlugin({
    render: "dynamic",
    buildIndex(page) {
      indexed++;
      return tagged.buildIndex(page);
    },
  });
  let invalidate: (() => void) | undefined;
  const capture: Plugin = {
    name: "capture",
    configure() {
      invalidate = () => this.invalidateLoader();
    },
  };
  const find = searcherOf([plugin, capture], undefined, () => input);
  expect(pagesOf(await find("deploy"))).toEqual(["/en/guide/deploy"]);
  expect(pagesOf(await find("site"))).toEqual(["/en/guide/deploy"]);
  // the pages of English, made once
  expect(indexed).toBe(3);

  input.push({ type: "page", path: "guide/host.md", data: { title: "Deploy to a host" } });
  invalidate!();
  expect(pagesOf(await find("deploy")).toSorted()).toEqual(["/en/guide/deploy", "/en/guide/host"]);
  expect(indexed).toBe(7);
});

test("a page with several tags from `buildIndex` has each of them on its headings and texts", async () => {
  const get = siteOf(
    zbsearchPlugin({
      buildIndex: (page) => ({
        id: page.url,
        url: page.url,
        title: page.data.title ?? page.url,
        structuredData: structured[page.url] ?? { headings: [], contents: [] },
        tag: page.url === "/guide/install" ? ["guide", "v2"] : undefined,
      }),
    }),
  );
  const search = await staticSearch(get, zbsearch);
  const requirements = await search("requirements", { tag: ["v2"] });
  expect(requirements).toEqual([
    {
      id: "/guide/install",
      url: "/guide/install",
      type: "page",
      content: "Installation",
      breadcrumbs: ["Guide"],
    },
    {
      id: "/guide/install#0",
      url: "/guide/install#requirements",
      type: "heading",
      content: "Requirements",
    },
  ]);
  expect(await search("requirements", { tag: ["guide"] })).toEqual(requirements);
  expect(await search("node", { tag: ["v2"] })).toEqual([
    requirements[0],
    {
      id: "/guide/install#1",
      url: "/guide/install#requirements",
      type: "text",
      content: "Node.js 24 or later is required.",
    },
  ]);
  // A page without a tag is left out of a search by tag.
  expect(await search("static", { tag: ["guide"] })).toEqual([]);
  expect(pagesOf(await search("static", {}))).toEqual(["/guide/deploy"]);
});

for (const [name, { plugin, client }] of Object.entries(engines)) {
  test(`${name}: a search by several tags keeps the pages with every one of them`, async () => {
    const get = siteOf(
      plugin({
        buildIndex: (page) => ({
          id: page.url,
          url: page.url,
          title: page.data.title ?? page.url,
          structuredData: structured[page.url] ?? { headings: [], contents: [] },
          tag: page.url === "/guide/install" ? ["guide", "v2"] : ["guide"],
        }),
      }),
    );
    const search = await staticSearch(get, client);
    expect(pagesOf(await search("install", { tag: ["guide"] })).toSorted()).toEqual([
      "/guide/install",
      "/plugins",
    ]);
    expect(pagesOf(await search("install", { tag: ["guide", "v2"] }))).toEqual(["/guide/install"]);
  });
}

for (const [name, { plugin, client }] of Object.entries(engines)) {
  test(`${name}: a record of a page doesn't take the id of the page at its URL with \`-2\`, like the posts of the Vitest docs`, async () => {
    const posts: Files = [
      { type: "page", path: "blog/v3.md", data: { title: "Version 3" } },
      { type: "page", path: "blog/v3-2.md", data: { title: "Version 3.2" } },
    ];
    const headings = {
      headings: ["Speed", "Browser", "Reporters"].map((content) => ({
        id: content.toLowerCase(),
        content,
      })),
      contents: [{ heading: "speed", content: "Runs faster." }],
    };
    const get = serve(
      createSite({ files: posts }).plugins(
        {
          name: "content",
          getPageStructuredData: (page) => (page.url === "/blog/v3" ? headings : undefined),
        },
        plugin(),
      ),
      { theme },
    );
    const search = await staticSearch(get, client);
    expect(pagesOf(await search("version", {})).toSorted()).toEqual(["/blog/v3", "/blog/v3-2"]);
    expect(await search("reporters", {})).toContainEqual(
      expect.objectContaining({ type: "heading", url: "/blog/v3#reporters" }),
    );
  });
}

test("zbsearch: the options of the search reach the browser with the index", async () => {
  // a typo, which only a tolerance of one edit matches
  expect(await (await staticSearch(siteOf(zbsearchPlugin()), zbsearch))("instalation", {})).toEqual(
    [],
  );
  const plugin = zbsearchPlugin({ search: { tolerance: 1 } });
  const search = await staticSearch(siteOf(plugin), zbsearch);
  expect(pagesOf(await search("instalation", {}))).toEqual(["/guide/install"]);
});

test("flexsearch: the options of the index of a language reach the browser with it", async () => {
  const get = siteOf(flexsearchPlugin({ languages: { en: { encoder: "CJK" } } }));
  const index = await (await get("/_vuesho/search/en.json")).json();
  expect(index.options).toEqual({ encoder: "CJK" });
  expect(pagesOf(await (await flexsearch(index))("Deploy", {}))).toContain("/guide/deploy");
});

test("flexsearch: an `Encoder` of FlexSearch searches on the server", async () => {
  // A filter of its own, which leaves "deploy" out of the index.
  const encoder = new Encoder({ filter: (term: string) => term !== "deploy" });
  await expect(
    siteOf(flexsearchPlugin({ document: { encoder } }))("/_vuesho/search/en.json"),
  ).rejects.toThrow('set `render: "dynamic"`');
  const server = siteOf(flexsearchPlugin({ document: { encoder }, render: "dynamic" }));
  expect(pagesOf(await fetchResults(server, "query=deploy"))).toEqual([]);
  expect(pagesOf(await fetchResults(server, "query=upload"))).toEqual(["/guide/deploy"]);
});

test('zbsearch: plugins of the database from a module fill `embeddings`, and a search takes `mode: "vector"`, in the browser and on the server', async () => {
  // Vectors by meaning, which put "server" next to "host": a search by words finds no page with "server".
  const vectorOf = (text: string) =>
    Array.from({ length: 512 }, (_, i) => Number(i === (/host|server/i.test(text) ? 0 : 1)));
  const embeddings: ZBSearchPlugin = {
    name: "embeddings",
    // A model of embeddings answers later, so the database waits for the insert.
    async beforeInsert(_db, _id, doc) {
      await Promise.resolve();
      doc.embeddings = vectorOf(String(doc.content));
    },
    async beforeSearch(_db, params) {
      Object.assign(params, { vector: { property: "embeddings", value: vectorOf(params.term!) } });
    },
  };
  setDatabaseModules({ plugins: [embeddings] });

  const server = siteOf(zbsearchPlugin({ plugins: "/src/search-plugins.ts", render: "dynamic" }));
  expect(await fetchResults(server, "query=server")).toEqual([]);
  expect(pagesOf(await fetchResults(server, "query=server&mode=vector"))).toEqual([
    "/guide/deploy",
  ]);

  const search = await staticSearch(
    siteOf(zbsearchPlugin({ plugins: "/src/search-plugins.ts" })),
    zbsearch,
  );
  expect(await search("server", {})).toEqual([]);
  expect(pagesOf(await search("server", { mode: "vector" }))).toEqual(["/guide/deploy"]);
});

for (const [name, { plugin }] of Object.entries(engines)) {
  test(`${name}: without vectors, a search with \`mode=vector\` searches by words`, async () => {
    const server = siteOf(plugin({ render: "dynamic" }));
    const response = await server("/_vuesho/search/en?query=deploy&mode=vector");
    expect(response.status).toBe(200);
    expect(pagesOf(await response.json())).toEqual(["/guide/deploy"]);
  });
}

test("minisearch: a typo, and a word of a name with dots, find their page", async () => {
  const search = await staticSearch(siteOf(minisearchPlugin()), minisearch);
  expect(pagesOf(await search("instalation", {}))).toEqual(["/guide/install"]);

  // `Intl.Segmenter` keeps `vi.useFakeTimers` as one word, where a reader looks for the name after the dot.
  const api: SearchIndex = {
    id: "/api",
    url: "/api",
    title: "API",
    structuredData: {
      headings: [],
      contents: [
        { content: "Call `vi.useFakeTimers()` before the test, and `config.test.ts` sets it." },
      ],
    },
  };
  const index = createIndex("en", toDocuments([api]));
  for (const query of ["useFakeTimers", "vi.useFakeTimers", "config"]) {
    expect(pagesOf(await createIndexSearch(index)(query, {}))).toEqual(["/api"]);
  }
});

test("minisearch: the stemmer of a module stems the pages and the queries in their language, in the browser and on the server", async () => {
  // Neither a prefix nor a typo of two letters reaches "upload" from "uploading", which the stemmer makes match.
  expect(
    await (
      await staticSearch(siteOf(minisearchPlugin()), minisearch)
    )("uploading", {}),
  ).toEqual([]);
  const languages = new Set<string>();
  setIndexModules({
    stemmer(word, lang) {
      languages.add(lang);
      return word === "uploading" ? "upload" : word;
    },
  });

  const options = { stemmer: "/src/search-stemmer.ts" };
  const index = await (await siteOf(minisearchPlugin(options))("/_vuesho/search/en.json")).json();
  expect(pagesOf(await minisearch(index)("uploading", {}))).toEqual(["/guide/deploy"]);
  const server = siteOf(minisearchPlugin({ ...options, render: "dynamic" }));
  expect(pagesOf(await fetchResults(server, "query=uploading"))).toEqual(["/guide/deploy"]);
  expect([...languages]).toEqual(["en"]);
});

test("minisearch: a stemmer that no Vite serves fails the index, naming where it is served", async () => {
  await expect(
    siteOf(minisearchPlugin({ stemmer: "/src/search-stemmer.ts" }))("/_vuesho/search/en.json"),
  ).rejects.toThrow("run the site with `vuesho dev`, `vuesho build` or its built server");
});

test("zbsearch: the tokenizer and the components of modules make the database, in the browser and on the server", async () => {
  // Without a stemmer, a plural doesn't match its singular, which a stemmer that drops a final "s" makes match.
  expect(await (await staticSearch(siteOf(zbsearchPlugin()), zbsearch))("uploads", {})).toEqual([]);
  const tokenizer = { stemming: true, stemmer: (word: string) => word.replace(/s$/, "") };

  for (const [options, modules] of [
    [{ tokenizer: "/src/search-tokenizer.ts" }, { tokenizer }],
    [{ components: "/src/search-components.ts" }, { components: { tokenizer } }],
  ] as const) {
    setDatabaseModules(modules);
    const index = await (await siteOf(zbsearchPlugin(options))("/_vuesho/search/en.json")).json();
    // The index holds the database only: the browser makes it with the same modules.
    expect(Object.keys(index)).not.toContain("tokenizer");
    expect(pagesOf(await zbsearch(index)("uploads", {}))).toEqual(["/guide/deploy"]);
    const server = siteOf(zbsearchPlugin({ ...options, render: "dynamic" }));
    expect(pagesOf(await fetchResults(server, "query=uploads"))).toEqual(["/guide/deploy"]);
  }

  // @ts-expect-error the tokenizer has its language
  zbsearchPlugin({ tokenizer: "/src/search-tokenizer.ts", language: "english" });
  // @ts-expect-error a tokenizer is a module, which the browser imports too
  zbsearchPlugin({ tokenizer });
});

test("zbsearch: modules that no Vite serves fail the index, naming where they are served", async () => {
  setDatabaseModules(undefined);
  await expect(
    siteOf(zbsearchPlugin({ tokenizer: "/src/search-tokenizer.ts" }))("/_vuesho/search/en.json"),
  ).rejects.toThrow("run the site with `vuesho dev`, `vuesho build` or its built server");
});

test("the recommended preset searches with MiniSearch, without the pages `filter` leaves out", async () => {
  const get = serve(
    createSite({ files }).plugins(
      content,
      recommendedPreset({ search: { filter: ({ path }) => path !== "/plugins" } }),
    ),
    { theme },
  );
  const search = await staticSearch(get, minisearch);
  expect(pagesOf(await search("install", {}))).toEqual(["/guide/install"]);
});

test("`additionalIndexes` adds records that aren't pages to the index of each language", async () => {
  const showcase: SearchIndex = {
    id: "/showcase",
    url: "/showcase",
    title: "Showcase",
    structuredData: { headings: [], contents: [{ content: "Sites built with the package." }] },
  };
  const languages: string[] = [];
  const get = serve(
    createSite({ files }).plugins(
      content,
      recommendedPreset({
        search: {
          filter: ({ path }) => path !== "/plugins",
          additionalIndexes({ lang }) {
            languages.push(lang);
            return [showcase];
          },
        },
      }),
    ),
    { theme },
  );
  const search = await staticSearch(get, minisearch);
  expect(pagesOf(await search("sites", {}))).toEqual(["/showcase"]);
  expect(pagesOf(await search("install", {}))).toEqual(["/guide/install"]);
  expect(languages).toEqual(["en"]);

  // A service receives them with the indexes of the pages.
  const urls: string[] = [];
  const service: Plugin = {
    name: "service",
    build: syncIndexes(
      "servicePlugin",
      { writeApiKey: "write-key", additionalIndexes: [showcase] },
      async function (_, indexesOf) {
        for (const index of await indexesOf("en")) urls.push(index.url);
      },
    ),
  };
  await siteOf(service).build();
  expect(urls).toContain("/showcase");
  expect(urls).toHaveLength(5);
});

test("a search engine of a package is a plugin from public entries, with the theme of its dialog", async () => {
  // typed by the declarations of the build, as a package sees them, and these tests by the sources
  const get = siteOf(acmeSearchPlugin() as Plugin);
  const index = await (await get("/_vuesho/search/en.json")).json();
  expect(index.map((page: { title: string }) => page.title)).toEqual([
    "Introduction",
    "Installation",
    "Deploy",
    "Plugins",
  ]);
  expect(await dialogOf(get)).toEqual({ type: "static" });
  // the routes of the built-in engines: on demand, the server searches with the engine
  const server = siteOf(acmeSearchPlugin({ render: "dynamic" }) as Plugin);
  expect(pagesOf(await fetchResults(server, "query=static"))).toEqual(["/guide/deploy"]);
  // its plugin brings its theme: a server whose app was built without it fails to start
  const unbuilt = serve(createSite({ files }).plugins(content, acmeSearchPlugin()), {
    theme: { ...theme, plugins: [] },
  });
  await expect(unbuilt("/")).rejects.toThrow(
    'The server has the plugins "content", "acme-search" (theme "acme-search/theme"),',
  );
});

test("each language has its index", async () => {
  const i18nFiles: Files = [
    { type: "page", path: "index.md", data: { title: "Home" } },
    { type: "page", path: "deploy.md", data: { title: "Deploy" } },
    { type: "page", path: "index.cn.md", data: { title: "主页" } },
    { type: "page", path: "deploy.cn.md", data: { title: "部署静态网站" } },
  ];
  const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });
  const get = serve(createSite({ files: i18nFiles }, { i18n }).plugins(minisearchPlugin()), {
    theme,
  });
  const cn = await minisearch(await (await get("/_vuesho/search/cn.json")).json());
  expect(pagesOf(await cn("静态", {}))).toEqual(["/cn/deploy"]);
  const en = await minisearch(await (await get("/_vuesho/search/en.json")).json());
  expect(pagesOf(await en("deploy", {}))).toEqual(["/en/deploy"]);
  expect(await en("静态", {})).toEqual([]);
});

test("a static output generates the index, and fails with a search on the server", async () => {
  const output = siteOf(minisearchPlugin(), { static: true });
  expect((await output.build()).files.has("/_vuesho/search/en.json")).toBe(true);

  const dynamic = siteOf(minisearchPlugin({ render: "dynamic" }), { static: true });
  await expect(dynamic.build()).rejects.toThrow("/_vuesho/search/en");
});

test("the index routes give the engine a reader of the indexes, so an engine that searches elsewhere reads no page", async () => {
  let indexed = 0;
  const searched: unknown[] = [];
  // the engine of a hosted store, like Mixedbread's, which searches the store in the language of its route
  const store: Plugin = {
    name: "store",
    rootProps: createSearchRootProps({}, function () {
      return getIndexValues(this, { render: "dynamic" });
    }),
    routes(fns) {
      createIndexRoutes(
        this,
        fns,
        {
          render: "dynamic",
          buildIndex(page) {
            indexed++;
            return {
              id: page.url,
              url: page.url,
              title: page.url,
              structuredData: { headings: [], contents: [] },
            };
          },
        },
        (_, { lang }) => ({
          search(query, options) {
            searched.push({ query, lang, options });
            return [{ id: "f1", url: "/guide/install", type: "page", content: "Installation" }];
          },
          export() {
            throw new Error("The store searches on the server.");
          },
        }),
      );
    },
  };
  const get = siteOf(store);
  expect(await dialogOf(get)).toEqual({ type: "fetch" });
  expect(pagesOf(await fetchResults(get, "query=install&tag=guide&limit=5"))).toEqual([
    "/guide/install",
  ]);
  expect(searched).toEqual([
    { query: "install", lang: "en", options: { tag: ["guide"], limit: 5 } },
  ]);
  expect(indexed).toBe(0);
});

test("index routes apart from the dialog, at a path of their own, beside the search of the site", async () => {
  // A feature that searches the titles of the pages with the engine of a package, like the tools of agents: its
  // routes, and the values that its part in the browser reads, are its own.
  const titles = (render: "static" | "dynamic"): Plugin => ({
    name: "titles",
    routes(fns) {
      createIndexRoutes(this, fns, { path: "/_titles", render }, async (indexes) => {
        const index: AcmeIndex = (await indexes()).map(({ url, title }) => ({
          url,
          title,
          text: "",
        }));
        return { export: () => index, search: acmeSearch(index) };
      });
      fns.createDataRoute({
        path: "/_titles.json",
        shared: true,
        load: () => getIndexValues(this, { render }),
      });
    },
  });

  // The site starts, so the feature made no dialog of its own beside the one of the search plugin.
  const get = siteOf([zbsearchPlugin(), titles("static")]);
  expect(await (await get("/_titles.json")).json()).toEqual({ type: "static" });
  const index: AcmeIndex = await (await get("/_titles/en.json")).json();
  expect(pagesOf(await acmeSearch(index)("deploy", {}))).toEqual(["/guide/deploy"]);
  expect(await dialogOf(get)).toEqual({ type: "static" });
  expect((await get.build()).paths).toEqual(
    expect.arrayContaining(["/_titles/en.json", "/_vuesho/search/en.json"]),
  );

  const server = siteOf([zbsearchPlugin(), titles("dynamic")]);
  expect(await (await server("/_titles.json")).json()).toEqual({ type: "fetch" });
  expect(pagesOf(await (await server("/_titles/en?query=deploy")).json())).toEqual([
    "/guide/deploy",
  ]);
  expect(await dialogOf(server)).toEqual({ type: "static" });
});

test("the dialog of each language gets the options of the plugin for the dialog, then the values of its language", async () => {
  // The options of a search service, with what its dialog doesn't read: the options of the root and of the index, and
  // the key that the build writes with, which stays on the server.
  const input: SearchOptions & { writeApiKey: string } = {
    tags: [{ name: "Guide", value: "guide" }],
    defaultTag: "guide",
    allowClear: true,
    delayMs: 300,
    links: [["Home", "/"]],
    hotKey: [{ key: "/", display: "/" }],
    filter: () => true,
    writeApiKey: "write-key",
  };
  const service: Plugin = {
    name: "service",
    rootProps: createSearchRootProps(input, async (lang) => ({ index: `docs_${lang}` })),
  };
  const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });
  const get = serve(createSite({ files: i18nFiles }, { i18n }).plugins(service), { theme });
  for (const lang of ["en", "cn"]) {
    expect(await dialogOf(get, lang)).toEqual({
      tags: [{ name: "Guide", value: "guide" }],
      defaultTag: "guide",
      allowClear: true,
      delayMs: 300,
      index: `docs_${lang}`,
    });
  }
});

test("a build with the write key gives the upload of a service the key, and the indexes of a language it reads", async () => {
  const uploads: {
    key: string;
    lang: string;
    pages: Pick<SearchIndex, "url" | "breadcrumbs">[];
  }[] = [];
  const service: Plugin = {
    name: "service",
    build: syncIndexes(
      "servicePlugin",
      { writeApiKey: "write-key", filter: ({ path }) => path !== "/plugins" },
      async function (key, indexesOf) {
        for (const lang of this.languages) {
          const pages = (await indexesOf(lang)).map(({ url, breadcrumbs }) => ({
            url,
            breadcrumbs,
          }));
          uploads.push({ key, lang, pages });
        }
      },
    ),
  };
  await siteOf(service).build();
  expect(uploads).toEqual([
    {
      key: "write-key",
      lang: "en",
      // with the folders of the page tree, and without the page `filter` leaves out
      pages: expect.arrayContaining([
        { url: "/" },
        { url: "/guide/install", breadcrumbs: ["Guide"] },
        { url: "/guide/deploy", breadcrumbs: ["Guide"] },
      ]),
    },
  ]);
  expect(uploads[0]!.pages).toHaveLength(3);
});

test("a key from a variable the build doesn't have leaves the index of a service, and says so", async () => {
  const uploaded: string[] = [];
  const service = (input: { writeApiKey?: string }): Plugin => ({
    name: "service",
    build: syncIndexes("servicePlugin", input, async (key) => void uploaded.push(key)),
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await siteOf(service({ writeApiKey: undefined })).build();
    expect(uploaded).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "[Vuesho] `writeApiKey` of `servicePlugin()` is empty, so the build left the index as it is: give it the key, like from an environment variable of the build, to upload the index.",
    );

    // Without the option, the site searches an index it fills itself.
    warn.mockClear();
    await siteOf(service({})).build();
    expect(uploaded).toEqual([]);
    expect(warn.mock.calls.flat().join()).not.toContain("writeApiKey");
  } finally {
    warn.mockRestore();
  }
});

test("a search index as a document of the search services of Fumadocs, with its id and its other fields apart", () => {
  const index = {
    id: "/guide/install",
    url: "/guide/install",
    title: "Installation",
    description: "Set up the package.",
    breadcrumbs: ["Guide"],
    tag: ["guide", "v2"],
    structuredData: structured["/guide/install"]!,
    // a field of the site's own, from `buildIndex`
    version: "v2",
  };
  expect(toServiceDocument(index)).toStrictEqual({
    id: "/guide/install",
    extra: { version: "v2" },
    document: {
      title: "Installation",
      description: "Set up the package.",
      breadcrumbs: ["Guide"],
      url: "/guide/install",
      structured: {
        headings: [{ id: "requirements", content: "Requirements" }],
        // Fumadocs types `heading` as a key of every text, `undefined` before the first heading.
        contents: [
          { heading: "requirements", content: "Node.js 24 or later is required." },
          { heading: undefined, content: "Run the install command of your package manager." },
        ],
      },
      tag: ["guide", "v2"],
    },
  });
});
