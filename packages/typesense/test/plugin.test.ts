import { afterEach, expect, test, vi } from "vitest";
import { createSite, type Plugin, type SourceFile } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { buildIndexDefault } from "vuesho/search";
import { getSearchDialogProps, serve } from "@vuesho/testing/serve";
import { typesensePlugin } from "../src";

const calls: { method: string; args: unknown }[] = [];
let server: { version: string; aliases: Record<string, string>; collections: Record<string, any> };
const missing = () => Object.assign(new Error("Not Found"), { httpStatus: 404 });
vi.mock("typesense", () => ({
  Client: class {
    constructor(args: unknown) {
      calls.push({ method: "client", args });
    }
    debug = { retrieve: async () => ({ version: server.version }) };
    aliases(name?: string) {
      if (name === undefined) {
        return {
          upsert: async (alias: string, mapping: { collection_name: string }) => {
            calls.push({ method: "alias", args: [alias, mapping.collection_name] });
            server.aliases[alias] = mapping.collection_name;
          },
        };
      }
      return {
        retrieve: async () => {
          const collection = server.aliases[name];
          if (!collection) throw missing();
          return { name, collection_name: collection };
        },
      };
    }
    collections(name?: string) {
      if (name === undefined) {
        return {
          create: async (schema: { name: string }) => {
            calls.push({ method: "create", args: schema });
            server.collections[schema.name] = { ...schema, synonyms: [], overrides: [] };
          },
        };
      }
      const of = () => server.collections[name];
      const resource = (key: "synonyms" | "overrides") => ({
        retrieve: async () => ({ [key]: of()[key] }),
        upsert: async (id: string, value: object) => {
          calls.push({ method: key, args: [name, id, value] });
          of()[key].push({ id, ...value });
        },
      });
      return {
        retrieve: async () => of(),
        delete: async () => void calls.push({ method: "delete", args: name }),
        documents: () => ({
          import: async (records: unknown[], options: unknown) =>
            void calls.push({ method: "import", args: { name, records, options } }),
        }),
        synonyms: () => resource("synonyms"),
        overrides: () => resource("overrides"),
      };
    }
  },
}));
afterEach(() => {
  calls.length = 0;
});

const files: SourceFile<{ pageData: { title?: string }; metaData: {} }>[] = [
  { type: "page", path: "index.md", data: { title: "Introduction" } },
  { type: "page", path: "guide/install.md", data: { title: "Installation" } },
  { type: "meta", path: "guide/meta.json", data: { title: "Guide" } },
];

const content: Plugin = {
  name: "content",
  getPageStructuredData: (page) =>
    page.url.endsWith("/guide/install")
      ? {
          headings: [
            { id: "requirements", content: "Requirements" },
            { id: "next", content: "Next Steps" },
          ],
          contents: [
            { content: "Install the package." },
            { heading: "requirements", content: "Node.js 24 or later is required." },
          ],
        }
      : undefined,
};

const options = {
  nodes: [{ url: "https://ts.example.com" }],
  apiKey: "search-key",
  collectionName: "docs",
};

function siteOf(plugin: Plugin<any>, languages?: string[]) {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  const served = serve(
    createSite({ files }, { i18n })
      .plugins(content, plugin)
      .config({
        site: { languages: languages && { cn: { lang: "zh-CN" } } },
      }),
  );
  return Object.assign(served, { dialog: (lang: string) => getSearchDialogProps(served, lang) });
}

const of = (method: string) => calls.filter((call) => call.method === method);

test("the dialog receives the search key", async () => {
  server = { version: "30.0", aliases: {}, collections: {} };
  const plugin = typesensePlugin({ ...options, writeApiKey: "admin-key", tags: [] });
  const dialog = await (await siteOf(plugin)).dialog("en");
  expect(dialog).toEqual({ ...options, tags: [] });
  expect(JSON.stringify(dialog)).not.toContain("admin-key");
});

test("a build fills a new collection, then points the alias at it", async () => {
  server = { version: "30.0", aliases: {}, collections: {} };
  await (await siteOf(typesensePlugin({ ...options, writeApiKey: "admin-key" }))).build();
  expect(calls[0]).toEqual({
    method: "client",
    args: { nodes: options.nodes, apiKey: "admin-key" },
  });
  const [create] = of("create");
  const schema = create!.args as { name: string; fields: { name: string; locale?: string }[] };
  expect(schema.name).toMatch(/^docs_\d+$/);
  expect(schema.fields.find((field) => field.name === "content")!.locale).toBe("en");

  const { records, options: importOptions } = of("import")[0]!.args as {
    records: Record<string, unknown>[];
    options: unknown;
  };
  expect(importOptions).toEqual({ action: "create" });
  const ofInstall = records.filter((record) => record.page_id === "/guide/install");
  expect(ofInstall.map((record) => [record.section, record.content])).toEqual([
    [undefined, "Install the package."],
    ["Requirements", "Requirements"],
    ["Requirements", "Node.js 24 or later is required."],
    ["Next Steps", "Next Steps"],
  ]);
  expect(ofInstall[0]).toMatchObject({
    title: "Installation",
    searchable_title: "Installation",
    url: "/guide/install",
    breadcrumbs: ["Guide"],
  });
  expect(ofInstall[2]).toMatchObject({ section_id: "requirements" });
  expect(ofInstall.slice(1).every((record) => !("searchable_title" in record))).toBe(true);

  expect(of("alias").map((call) => call.args)).toEqual([["docs", schema.name]]);
  expect(of("delete")).toEqual([]);
});

test("a build keeps the synonyms and curations of the collection it replaces", async () => {
  server = {
    version: "30.0",
    aliases: { docs: "docs_1" },
    collections: { docs_1: { name: "docs_1", synonym_sets: ["terms"], curation_sets: ["pins"] } },
  };
  await (await siteOf(typesensePlugin({ ...options, writeApiKey: "admin-key" }))).build();
  expect(of("create")[0]!.args).toMatchObject({
    synonym_sets: ["terms"],
    curation_sets: ["pins"],
  });
  expect(calls.map((call) => call.method).slice(-2)).toEqual(["alias", "delete"]);
  expect(of("delete")[0]!.args).toBe("docs_1");

  calls.length = 0;
  server = {
    version: "29.0",
    aliases: { docs: "docs_1" },
    collections: {
      docs_1: {
        name: "docs_1",
        synonyms: [{ id: "vue", synonyms: ["vue", "vuejs"] }],
        overrides: [{ id: "pin", rule: { query: "install", match: "exact" } }],
      },
    },
  };
  await (await siteOf(typesensePlugin({ ...options, writeApiKey: "admin-key" }))).build();
  const name = (of("create")[0]!.args as { name: string }).name;
  expect(of("synonyms").map((call) => call.args)).toEqual([
    [name, "vue", { synonyms: ["vue", "vuejs"] }],
  ]);
  expect(of("overrides").map((call) => call.args)).toEqual([
    [name, "pin", { rule: { query: "install", match: "exact" } }],
  ]);
});

test("on a site with languages, each language has its own collection", async () => {
  server = { version: "30.0", aliases: {}, collections: {} };
  const started = await siteOf(typesensePlugin({ ...options, writeApiKey: "admin-key" }), [
    "en",
    "cn",
  ]);
  expect((await started.dialog("cn")).collectionName).toBe("docs_cn");
  await started.build();
  expect(of("alias").map((call) => (call.args as string[])[0])).toEqual(["docs_en", "docs_cn"]);
  const locales = of("create").map(
    (call) =>
      (call.args as { fields: { name: string; locale?: string }[] }).fields.find(
        (field) => field.name === "content",
      )!.locale,
  );
  expect(locales).toEqual(["en", "zh"]);
});

test("a record has the tags of its page as a list, and the other fields of its index", async () => {
  server = { version: "30.0", aliases: {}, collections: {} };
  const plugin = typesensePlugin({
    ...options,
    writeApiKey: "admin-key",
    async buildIndex(page) {
      return { ...(await buildIndexDefault.call(this, page)), tag: "guide", version: "v2" };
    },
  });
  await (await siteOf(plugin)).build();
  const { records } = of("import")[0]!.args as { records: Record<string, unknown>[] };
  for (const record of records) expect(record).toMatchObject({ tag: ["guide"], version: "v2" });
});

test("a build without `writeApiKey` leaves the collection to the site", async () => {
  await (await siteOf(typesensePlugin(options))).build();
  expect(calls).toEqual([]);
});
