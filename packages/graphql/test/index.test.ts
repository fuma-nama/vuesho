import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { printSchema } from "graphql";
import type { TOCEntry } from "vuesho/config";
import { buildSchemaFromSDL } from "../src/schema/build";
import { createGraphQL, graphqlPlugin, type GraphQLPageProps } from "../src";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const store = path.join(cwd, "./fixtures/store.graphql");

function create() {
  return createGraphQL({ input: { store } });
}

/** What the plugin renders of a page: the props of its body, its table of contents and its Markdown. */
function pluginOf() {
  const plugin = graphqlPlugin() as unknown as Record<
    "getPageBody" | "getPageToc" | "getPageText",
    (page: { data: object }) => unknown
  >;
  return {
    props: (data: object) => (plugin.getPageBody({ data }) as { props: GraphQLPageProps }).props,
    toc: (data: object) => plugin.getPageToc({ data }) as TOCEntry[],
    text: (data: object) => plugin.getPageText({ data }) as string,
  };
}

/** The data of a page of the source, and what the badge of the page in the page tree shows. */
const pageOf = (data: object) =>
  data as { title: string; description?: string } & Record<symbol, { meta: object }>;

describe("GraphQL source", () => {
  test("a page per operation, grouped by kind", async () => {
    const files = await create().staticSource().files();

    expect(
      files.map((file) =>
        file.type === "page"
          ? {
              path: file.path,
              title: file.data.title,
              description: (file.data as { description?: string }).description,
              meta: pageOf(file.data)[Symbol.for("vuesho:api-docs")]!.meta,
            }
          : { path: file.path, meta: file.data },
      ),
    ).toMatchSnapshot();
  });

  test("the data of a page, which the browser receives, and what the plugin reads of it", async () => {
    const server = create();
    const files = await server.staticSource().files();
    const file = files.find((file) => file.path === "queries/orders.md");

    expect(file?.type).toBe("page");
    const data = pageOf(file!.data);
    // The browser receives the data as JSON, without the schema.
    expect(JSON.parse(JSON.stringify(data))).toEqual({
      title: "Orders",
      description: "List all orders.",
      full: true,
    });

    expect(pluginOf().props(data)).toEqual({
      schema: "store",
      items: [{ type: "operation", kind: "query", name: "orders" }],
      showDescription: false,
    });

    // The pages of types are opt-in.
    expect(files.some((file) => file.path.startsWith("objects/"))).toBe(false);
    const typeServer = create();
    const typeFiles = await typeServer.staticSource({ includeTypes: true }).files();
    const typeFile = typeFiles.find((file) => file.path === "objects/Order.md");
    expect(pluginOf().props(typeFile!.data).items).toEqual([
      { type: "type", kind: "object", name: "Order" },
    ]);
  });

  test("the description of an operation is the description of its page, and not in its body", async () => {
    const server = create();
    const files = await server.staticSource().files();
    const data = pageOf(files.find((file) => file.path === "queries/orders.md")!.data);

    expect(data.description).toBe("List all orders.");
    expect(pluginOf().props(data).showDescription).toBe(false);
  });

  test("a page per operation, with meta files", async () => {
    const files = await create().staticSource({ meta: true }).files();
    const metaFiles = files.filter((file) => file.type === "meta");

    expect(metaFiles).toMatchSnapshot();
  });

  test("a page per schema", async () => {
    const server = create();
    const files = await server.staticSource({ per: "file" }).files();

    expect(files).toHaveLength(1);
    const file = files[0]!;
    expect(file.path).toBe("store.md");

    // The items of a page of a schema show their descriptions in its body.
    const props = pluginOf().props(file.data);
    expect(props.showTitle).toBe(true);
    expect(props.showDescription).toBe(true);

    expect(
      pluginOf()
        .toc(file.data)
        .map((item) => item.title),
    ).toMatchInlineSnapshot(`
      [
        "Customer",
        "Orders",
        "Search",
        "Node",
        "Create Order",
        "Legacy Create Order",
        "Order Updated",
      ]
    `);

    // The page is named after the ID of the schema, which may have a dot.
    const versioned = await createGraphQL({ input: { "store.v2": store } })
      .staticSource({ per: "file" })
      .files();
    expect(versioned[0]!.path).toBe("store.v2.md");
    expect(versioned[0]!.data.title).toBe("store.v2");

    const typesServer = create();
    const withTypes = await typesServer
      .staticSource({
        per: "file",
        includeTypes: (type) => type.name.startsWith("Order"),
      })
      .files();
    expect(pluginOf().toc(withTypes[0]!.data).slice(7)).toEqual([
      { depth: 2, title: "OrderStatus", url: "#orderstatus" },
      { depth: 2, title: "Order", url: "#order" },
      { depth: 2, title: "OrderFilter", url: "#orderfilter" },
      { depth: 2, title: "OrderCreateInput", url: "#ordercreateinput" },
    ]);
  });

  test("pages of a builder of your own", async () => {
    const files = await create()
      .staticSource({
        per: "custom",
        toPages(builder) {
          builder.create({
            type: "operation",
            path: "my-orders.md",
            info: { title: "My Orders" },
            item: { kind: "query", name: "orders" },
          });
        },
      })
      .files();

    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("my-orders.md");
    expect(files[0]!.data.title).toBe("My Orders");
  });

  test("folders of a function, and no folders", async () => {
    const grouped = await create()
      .staticSource({
        includeTypes: true,
        groupBy: (entry) => (entry.type === "operation" ? "Operations" : "Types"),
        slugify: (name) => name.toLowerCase(),
      })
      .files();
    expect(grouped.find((file) => file.path === "operations/orders.md")).toBeDefined();
    expect(grouped.find((file) => file.path === "types/order.md")).toBeDefined();

    const flat = await create().staticSource({ groupBy: "none" }).files();
    expect(flat.map((file) => file.path)).toContain("orders.md");
  });

  test("SDL text and `GraphQLSchema` inputs", async () => {
    const sdl = `
type Query {
  hello: String!
}
`.trim();

    const fromText = createGraphQL({ input: { api: sdl } });
    expect((await fromText.get("api")).sdl).toBe(sdl);

    const fromInstance = createGraphQL({
      input: { api: () => buildSchemaFromSDL(sdl) },
    });
    const loaded = await fromInstance.get("api");
    expect(loaded.sdl).toBe(printSchema(loaded.schema));
  });

  test("SDL files merged into one schema, with their type extensions", async () => {
    const server = createGraphQL({
      input: { api: ["type Query { hello: String }", "extend type Query { world: String }"] },
    });
    const { schema } = await server.get("api");

    expect(Object.keys(schema.getQueryType()!.getFields())).toEqual(["hello", "world"]);
  });

  test("an introspection result", async () => {
    const { introspectionFromSchema } = await import("graphql");
    const schema = buildSchemaFromSDL("type Query { hello: String }");
    const server = createGraphQL({ input: { api: { data: introspectionFromSchema(schema) } } });

    expect((await server.get("api")).sdl).toContain("hello: String");
  });

  test("the IDs of a list are the names of the files, and only the schemas of `input` load", async () => {
    const server = createGraphQL({ input: [store] });
    expect(server.ids).toEqual(["store"]);

    await expect(server.get("type Query { hello: String }")).rejects.toThrow("isn't in `input`");
    await expect(server.get("constructor")).rejects.toThrow("isn't in `input`");
  });
});

describe("buildSchemaFromSDL", () => {
  test("type extensions", () => {
    const schema = buildSchemaFromSDL(
      `
type Query {
  hello: String!
}

extend type Query {
  world: String!
}
`.trim(),
    );

    const fields = schema.getQueryType()!.getFields();
    expect(Object.keys(fields)).toEqual(["hello", "world"]);
  });
});
