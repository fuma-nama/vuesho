import { expect, test, vi } from "vitest";
import { createAPIDocuments, type DocumentInput, type PageEntry } from "@vuesho/api-docs/server";

const none = {
  name: "test",
  entries: () => [],
  page: () => ({ props: {}, meta: {} }),
};

const storeOf = (input: DocumentInput<object>) =>
  createAPIDocuments({
    ...none,
    kind: "OpenAPI document",
    input,
    load: async (value) => ({ value }),
  });

test("an ID is the key of the record, or the name of a file or the last segment of a URL, and nothing loads before a read", () => {
  const load = vi.fn(() => "./museum.yaml");
  expect(
    storeOf([
      "./specs/petstore.yaml",
      "https://registry.scalar.com/@scalar/apis/galaxy?format=json",
    ]).ids,
  ).toEqual(["petstore", "galaxy"]);
  expect(storeOf({ "museum-v1.2": load }).ids).toEqual(["museum-v1.2"]);
  expect(load).not.toHaveBeenCalled();
});

test("an ID that isn't URL-safe, or two documents with one ID, fail and name the fix", () => {
  expect(() => storeOf({ "my api": "./museum.yaml" })).toThrow(
    '[Vuesho] The OpenAPI document "my api" of `input` has an ID that isn\'t URL-safe: name it with letters, digits, "-", "_", "." and "~".',
  );
  expect(() => storeOf({ "..": "./museum.yaml" })).toThrow("isn't URL-safe");
  expect(() => storeOf(["https://api.example.com/"])).toThrow(
    '[Vuesho] The OpenAPI document "https://api.example.com/" of `input` has the ID "", which isn\'t URL-safe: give it an ID in a record, like `input: { api: "https://api.example.com/" }`.',
  );
  expect(() => storeOf(["./v1/openapi.yaml", "https://example.com/v2/openapi.json"])).toThrow(
    '[Vuesho] The OpenAPI documents "./v1/openapi.yaml" and "https://example.com/v2/openapi.json" of `input` both have the ID "openapi": give each an ID in a record, like `input: { a: "./v1/openapi.yaml", b: "https://example.com/v2/openapi.json" }`.',
  );
});

test("refuses documents not listed in input", async () => {
  const store = storeOf(["./petstore.yaml"]);
  await expect(store.get("museum")).rejects.toThrow(
    '[Vuesho] The OpenAPI document "museum" isn\'t in `input`, and only the documents of `input` load.',
  );
  await expect(store.get("constructor")).rejects.toThrow("isn't in `input`");
  await expect(store.get("__proto__")).rejects.toThrow("isn't in `input`");
});

test("a document loads once from its input or what its function gives, and a failed load again on the next call", async () => {
  const load = vi.fn(async (value: string | object) => {
    if (load.mock.calls.length === 1) throw new Error("offline");
    return { value };
  });
  const document = { openapi: "3.2.0" };
  const store = createAPIDocuments({
    ...none,
    kind: "OpenAPI document",
    input: { api: async () => document, file: "./museum.yaml" },
    load,
  });

  await expect(store.get("api")).rejects.toThrow("offline");
  const first = await store.get("api");
  expect(first).toEqual({ value: document });
  expect(await store.get("api")).toBe(first);
  expect(await store.getAll()).toEqual({ api: first, file: { value: "./museum.yaml" } });
  expect(load).toHaveBeenCalledTimes(3);
});

test("in development, a document loads on each read", async () => {
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    const load = vi.fn(async (value: string | object) => ({ value }));
    const complete = vi.fn(async (docs: Record<string, object>) => docs);
    const store = createAPIDocuments({ ...none, kind: "document", input: ["a.yaml"], load });
    const together = createAPIDocuments({
      ...none,
      kind: "document",
      input: ["b.yaml"],
      load,
      all: complete,
    });

    await store.get("a");
    await store.get("a");
    await together.get("b");
    await together.getAll();
    expect(load).toHaveBeenCalledTimes(4);
    expect(complete).toHaveBeenCalledTimes(2);
  } finally {
    process.env.NODE_ENV = env;
  }
});

const entries: PageEntry[] = [
  {
    type: "group",
    path: "pets",
    info: { title: "Pets", description: "Everything about pets" },
    entries: [
      {
        type: "operation",
        path: "pets/list.md",
        info: { title: "List pets", description: "All." },
      },
      { type: "operation", path: "pets/create.md", info: { title: "Create a pet" } },
    ],
  },
  { type: "page", path: "health.md", info: { title: "Health", description: "The status." } },
];

const documentsOf = (load: () => Promise<object> = async () => ({})) =>
  createAPIDocuments({
    name: "test",
    kind: "test document",
    input: { api: load },
    load: async (value) => value as object,
    entries: () => entries,
    page: (entry) => ({
      props: { path: entry.path },
      meta: { type: entry.type },
    }),
  });

test("a page per entry, shared with every language, with its description", async () => {
  const files = await documentsOf().staticSource({ baseDir: "api" }).files();
  expect(JSON.parse(JSON.stringify(files))).toEqual([
    {
      type: "page",
      path: "pets/list.md",
      data: { title: "List pets", description: "All.", full: true },
      locale: "$",
    },
    {
      type: "page",
      path: "pets/create.md",
      data: { title: "Create a pet", full: true },
      locale: "$",
    },
    {
      type: "page",
      path: "health.md",
      data: { title: "Health", description: "The status.", full: true },
      locale: "$",
    },
  ]);
});

test("`meta` gives each folder a meta file, with the pages in their order, or with the `separator` style", async () => {
  const metaOf = async (meta: object | true) =>
    (await documentsOf().staticSource({ meta }).files())
      .filter((file) => file.type === "meta")
      .map((file) => file.data);

  expect(await metaOf(true)).toEqual([
    { title: undefined, description: undefined, pages: ["pets", "health"] },
    { title: "Pets", description: "Everything about pets", pages: ["list", "create"] },
  ]);
  expect((await metaOf({ folderStyle: "separator" }))[0]).toMatchObject({
    pages: ["---Pets---", "...pets", "health"],
  });
});

test("a dynamic source reads the documents each time, and keeps the files of a document whose text didn't change", async () => {
  let version = 1;
  const load = vi.fn(async () => ({ version: Math.floor(version) }));
  const source = documentsOf(load).dynamicSource();
  const files = source.files as () => Promise<unknown[]>;

  const first = await files();
  version = 1.5;
  const same = await files();
  version = 2;
  const changed = await files();
  expect(load).toHaveBeenCalledTimes(3);
  expect(same[0]).toBe(first[0]);
  expect(changed[0]).not.toBe(first[0]);
});

test("documents that share a folder give it one meta file, with each entry once, in the order they first appear", async () => {
  const store = createAPIDocuments({
    name: "test",
    kind: "test document",
    input: { v1: async () => ({}), v2: async () => ({}) },
    load: async (value) => value as object,
    entries: (id): PageEntry[] =>
      id === "v1"
        ? entries
        : [
            {
              type: "group",
              path: "pets",
              info: { title: "Pets" },
              entries: [{ type: "operation", path: "pets/delete.md", info: { title: "Delete" } }],
            },
            { type: "page", path: "health.md", info: { title: "Health" } },
            { type: "page", path: "status.md", info: { title: "Status" } },
          ],
    page: () => ({ props: {}, meta: {} }),
  });
  const metaOf = async (files: { type: string; path: string; data: unknown }[]) =>
    files.filter((file) => file.type === "meta").map(({ path, data }) => ({ path, data }));
  const expected = [
    { path: "meta.json", data: { pages: ["pets", "health", "status"] } },
    {
      path: "pets/meta.json",
      data: { title: "Pets", pages: ["list", "create", "delete"] },
    },
  ];

  expect(await metaOf(await store.staticSource({ meta: true }).files())).toMatchObject(expected);
  const dynamic = store.dynamicSource({ meta: true }).files as () => Promise<never[]>;
  expect(await metaOf(await dynamic())).toMatchObject(expected);
  expect(await metaOf(await dynamic())).toMatchObject(expected);
  expect(
    (await metaOf(await store.staticSource({ meta: { folderStyle: "separator" } }).files()))[0],
  ).toMatchObject({ data: { pages: ["---Pets---", "...pets", "health", "status"] } });
});
