import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SourceFile } from "vuesho/config";
import {
  createOpenAPI,
  openapiPlugin,
  type CreateOpenAPIOptions,
  type Document,
  type OpenAPIPageProps,
  type OpenAPISourceOptions,
  type OperationItem,
  type TagObject,
} from "../src";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const fixture = (file: string) => path.join(cwd, "fixtures", file);

async function filesOf(input: CreateOpenAPIOptions["input"], options: OpenAPISourceOptions) {
  const openapi = createOpenAPI({ input });
  const files = await openapi.staticSource(options).files();
  const plugin = openapiPlugin();
  /** The props of the body of a page, which the plugin renders. */
  const propsOf = (data: object) =>
    (plugin.getPageBody as unknown as (page: { data: object }) => { props: OpenAPIPageProps })({
      data,
    }).props;
  return { files, propsOf };
}

/** The files of a source: a page with the data the browser receives and the props of its body, or a meta file. */
async function summaryOf(input: CreateOpenAPIOptions["input"], options: OpenAPISourceOptions) {
  const { files, propsOf } = await filesOf(input, options);
  return files.map((file) => {
    if (file.type === "meta") return { path: file.path, data: file.data };
    return {
      path: file.path,
      data: JSON.parse(JSON.stringify(file.data)),
      props: propsOf(file.data),
    };
  });
}

/** A page of one operation, without its description in the body. */
const operationPage = (
  path: string,
  document: string,
  title: string,
  operation: OperationItem,
  description?: string,
) => ({
  path,
  data: {
    title,
    ...(description && { description }),
    full: true,
  },
  props: { document, operations: [operation], showDescription: false },
});

/** A page of the operations of a tag or a document, each with its title. */
const groupPage = (
  path: string,
  document: string,
  title: string,
  operations: OperationItem[],
  description?: string,
) => ({
  path,
  data: { title, ...(description && { description }), full: true },
  props: { showTitle: true, showDescription: true, document, operations, webhooks: [] },
});

const products = (path = "products/{productId}") => ({ path: `/${path}`, method: "get" as const });
const inventory = { path: "/inventory/{productId}", method: "get" as const };
const productsTag = { title: "Products", description: "Operations related to products." };
const inventoryTag = { title: "Inventory", description: "Operations related to inventory." };
const productDetails = "Retrieve details of a product by its ID.";
const inventoryDetails = "Retrieve inventory details for a specific product.";

describe("the pages of a static source", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a page per operation", async () => {
    expect(await summaryOf({ petstore: fixture("petstore.yaml") }, { per: "operation" })).toEqual([
      operationPage("listPets.md", "petstore", "List all pets", { path: "/pets", method: "get" }),
      operationPage("createPets.md", "petstore", "Create a pet", { path: "/pets", method: "post" }),
      operationPage("showPetById.md", "petstore", "Info for a specific pet", {
        path: "/pets/{petId}",
        method: "get",
      }),
    ]);
  });

  test("an operation of the method QUERY of OpenAPI 3.2", async () => {
    const out = await summaryOf(
      {
        query: {
          openapi: "3.2.0",
          info: { title: "Search", version: "1.0.0" },
          paths: {
            "/search": {
              query: { operationId: "search", responses: { "200": { description: "OK" } } },
            },
          },
        },
      },
      { per: "operation" },
    );

    expect(out).toEqual([
      operationPage("search.md", "query", "Search", { path: "/search", method: "query" }),
    ]);
  });

  test("a page per tag, with the description of the tag", async () => {
    const museum = (path: string, method: OperationItem["method"]) => ({ path, method });
    expect(await summaryOf({ museum: fixture("museum.yaml") }, { per: "tag" })).toEqual([
      groupPage(
        "operations.md",
        "museum",
        "Operations",
        [museum("/museum-hours", "get")],
        "Operational information about the museum.",
      ),
      groupPage(
        "events.md",
        "museum",
        "Events",
        [
          museum("/special-events", "get"),
          museum("/special-events", "post"),
          museum("/special-events/{eventId}", "get"),
          museum("/special-events/{eventId}", "patch"),
          museum("/special-events/{eventId}", "delete"),
        ],
        "Special events hosted by the Museum",
      ),
      groupPage(
        "tickets.md",
        "museum",
        "Tickets",
        [museum("/tickets", "post"), museum("/tickets/{ticketId}/qr", "get")],
        "Museum tickets for general entrance or special events.",
      ),
    ]);
  });

  test("a page per document, for each document", async () => {
    const out = await summaryOf(
      { petstore: fixture("petstore.yaml"), unkey: fixture("unkey.json") },
      { per: "file" },
    );

    expect(out).toEqual([
      groupPage("petstore.md", "petstore", "Swagger Petstore", [
        { path: "/pets", method: "get" },
        { path: "/pets", method: "post" },
        { path: "/pets/{petId}", method: "get" },
      ]),
      groupPage("unkey.md", "unkey", "Unkey Api", [
        { path: "/v1/liveness", method: "get" },
        { path: "/v1/keys.getKey", method: "get" },
        { path: "/v1/keys.deleteKey", method: "post" },
        { path: "/v1/keys.createKey", method: "post" },
        { path: "/v1/keys.verifyKey", method: "post" },
        { path: "/v1/keys.updateKey", method: "post" },
        { path: "/v1/keys.updateRemaining", method: "post" },
        { path: "/v1/keys.getVerifications", method: "get" },
        { path: "/v1/apis.getApi", method: "get" },
        { path: "/v1/apis.createApi", method: "post" },
        { path: "/v1/apis.listKeys", method: "get" },
        { path: "/v1/apis.deleteApi", method: "post" },
      ]),
    ]);
  });

  test("a document that can't be read fails, naming its ID and its file, or only its ID", async () => {
    const file = fixture("non-existent.yaml");
    await expect(filesOf([file], { per: "file" })).rejects.toThrow(
      `[Vuesho] The OpenAPI document "non-existent" (${file}) can't be read.`,
    );
    const inline = { openapi: "3.1.0", paths: { "/a": { $ref: "./missing.yaml" } } };
    await expect(filesOf({ inline } as never, { per: "file" })).rejects.toThrow(
      `[Vuesho] The OpenAPI document "inline" can't be read.`,
    );
  });

  test("an operation of a path item that is a reference is named by its `operationId`", async () => {
    const document = {
      openapi: "3.1.0",
      info: { title: "Refs", version: "1" },
      paths: { "/items": { $ref: "#/components/pathItems/items" } },
      components: {
        pathItems: {
          items: { get: { operationId: "listItems", responses: { "200": { description: "OK" } } } },
        },
      },
    };
    const { files } = await filesOf({ refs: document as never }, { per: "operation" });
    expect(files.map((file) => file.path)).toEqual(["listItems.md"]);
  });

  test("a page per document is named by its ID, which may hold a `.`", async () => {
    const document = { openapi: "3.1.0", info: { title: "API", version: "1" }, paths: {} };
    const { files } = await filesOf(
      { "api.v1": document as never, "api.v2": document as never },
      { per: "file" },
    );
    expect(files.map((file) => file.path)).toEqual(["api.v1.md", "api.v2.md"]);
  });

  test("operations grouped by tag, in folders named by the paths with the `v1` names", async () => {
    const out = await summaryOf(
      { products: fixture("products.yaml") },
      { per: "operation", groupBy: "tag", name: { algorithm: "v1" } },
    );

    expect(out).toEqual([
      operationPage(
        "products/products/productid/get.md",
        "products",
        "Get product details",
        products(),
        productDetails,
      ),
      operationPage(
        "products/inventory/productid/get.md",
        "products",
        "Get product inventory",
        inventory,
        inventoryDetails,
      ),
      operationPage(
        "inventory/inventory/productid/get.md",
        "products",
        "Get product inventory",
        inventory,
        inventoryDetails,
      ),
    ]);
  });

  test("operations grouped by the hierarchy of the tags, with meta files", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await summaryOf(
      { store: fixture("tag-hierarchy.yaml") },
      { per: "operation", groupBy: "tag", meta: true },
    );

    // The tag of the kind `badge` doesn't group, which a warning says.
    expect(warn).toHaveBeenCalledOnce();
    expect(out).toEqual([
      operationPage("store/products/listProducts.md", "store", "List products", {
        path: "/products",
        method: "get",
      }),
      { path: "store/products/meta.json", data: { ...productsTag, pages: ["listProducts"] } },
      operationPage(
        "store/inventory/getInventoryForProduct.md",
        "store",
        "Get product inventory",
        inventory,
      ),
      {
        path: "store/inventory/meta.json",
        data: { ...inventoryTag, pages: ["getInventoryForProduct"] },
      },
      {
        path: "store/meta.json",
        data: {
          title: "Store",
          description: "Product areas of the store.",
          pages: ["products", "inventory"],
        },
      },
      operationPage("unknown/healthCheck.md", "store", "Health check", {
        path: "/health",
        method: "get",
      }),
      { path: "unknown/meta.json", data: { title: "Unknown", pages: ["healthCheck"] } },
      { path: "meta.json", data: { pages: ["store", "unknown"] } },
    ]);
  });

  test("a page per tag, in the folders of `x-tagGroups`", async () => {
    const out = await summaryOf(
      {
        example: {
          openapi: "3.1.0",
          info: { title: "Example", version: "1.0.0" },
          tags: [{ name: "Contexts" }, { name: "Submissions" }, { name: "VAT" }],
          "x-tagGroups": [
            { name: "KSeF", tags: ["Contexts", "Submissions"] },
            { name: "Verification", tags: ["VAT"] },
          ],
          paths: {
            "/ksef/contexts": { get: { tags: ["Contexts"], summary: "List contexts" } },
            "/ksef/submissions": {
              post: { tags: ["Submissions"], summary: "Submit an invoice" },
            },
            "/vat/{taxId}": { get: { tags: ["VAT"], summary: "Verify a VAT number" } },
          },
        } as never,
      },
      { per: "tag", meta: true },
    );

    // A group or a tag without a `summary` takes a title from its name, as Fumadocs does.
    expect(out).toEqual([
      groupPage("ksef/contexts.md", "example", "Contexts", [
        { path: "/ksef/contexts", method: "get" },
      ]),
      groupPage("ksef/submissions.md", "example", "Submissions", [
        { path: "/ksef/submissions", method: "post" },
      ]),
      { path: "ksef/meta.json", data: { title: "KSeF", pages: ["contexts", "submissions"] } },
      groupPage("verification/vat.md", "example", "VAT", [{ path: "/vat/{taxId}", method: "get" }]),
      { path: "verification/meta.json", data: { title: "Verification", pages: ["vat"] } },
      { path: "meta.json", data: { pages: ["ksef", "verification"] } },
    ]);
  });

  test("a page per tag, in the folders of the hierarchy of the tags", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { files: out, propsOf } = await filesOf(
      {
        store: {
          openapi: "3.2.0",
          info: { title: "Store API", version: "1.0.0" },
          tags: [
            { name: "store", summary: "Store" },
            { name: "products", parent: "store" },
            { name: "beta", kind: "badge" },
          ],
          paths: {
            "/store": { get: { operationId: "getStore", tags: ["store"] } },
            "/products": {
              get: { operationId: "listProducts", tags: ["products", "products", "beta"] },
            },
            "/orders": { get: { operationId: "listOrders", tags: ["orders"] } },
            "/health": { get: { operationId: "healthCheck", tags: ["beta"] } },
          },
        },
      },
      { per: "tag", meta: true },
    );
    const file = (name: string) => out.find((item) => item.path === name)!;

    expect(warn).toHaveBeenCalledOnce();
    expect(out.map((file) => file.path).sort()).toEqual([
      "meta.json",
      "orders.md",
      "store/meta.json",
      "store/products.md",
      "store/store.md",
      "unknown.md",
    ]);
    expect(file("meta.json").data).toEqual({ pages: ["store", "orders", "unknown"] });
    expect(file("store/meta.json").data).toEqual({ title: "Store", pages: ["store", "products"] });
    // The operation is listed once, despite the repeated tag.
    expect(propsOf(file("store/products.md").data).operations).toEqual([
      { path: "/products", method: "get" },
    ]);
  });

  test("a meta file of the pages of the operations", async () => {
    const out = await summaryOf(
      { products: fixture("products.yaml") },
      { per: "operation", meta: true },
    );

    expect(out).toEqual([
      operationPage(
        "getProductDetails.md",
        "products",
        "Get product details",
        products(),
        productDetails,
      ),
      operationPage(
        "getInventoryForProduct.md",
        "products",
        "Get product inventory",
        inventory,
        inventoryDetails,
      ),
      { path: "meta.json", data: { pages: ["getProductDetails", "getInventoryForProduct"] } },
    ]);
  });

  test("meta files of the folders of the tags", async () => {
    const out = await summaryOf(
      { products: fixture("products.yaml") },
      { per: "operation", groupBy: "tag", meta: true },
    );

    expect(out).toEqual([
      operationPage(
        "products/getProductDetails.md",
        "products",
        "Get product details",
        products(),
        productDetails,
      ),
      operationPage(
        "products/getInventoryForProduct.md",
        "products",
        "Get product inventory",
        inventory,
        inventoryDetails,
      ),
      {
        path: "products/meta.json",
        data: { ...productsTag, pages: ["getProductDetails", "getInventoryForProduct"] },
      },
      operationPage(
        "inventory/getInventoryForProduct.md",
        "products",
        "Get product inventory",
        inventory,
        inventoryDetails,
      ),
      { path: "inventory/meta.json", data: { ...inventoryTag, pages: ["getInventoryForProduct"] } },
      { path: "meta.json", data: { pages: ["products", "inventory"] } },
    ]);
  });

  /** A document with a tag of a display name, and two methods on one path. */
  const shop: Document = {
    openapi: "3.2.0",
    info: { title: "Shop", version: "1.0.0" },
    tags: [{ name: "Order Items", "x-displayName": "Items of an order" } as TagObject],
    paths: {
      "/orders/{id}": {
        get: { operationId: "getOrder", summary: "Get an order", tags: ["Order Items"] },
        delete: { operationId: "deleteOrder", summary: "Delete an order", tags: ["Order Items"] },
      },
    },
  };
  const getOrder = { path: "/orders/{id}", method: "get" as const };
  const deleteOrder = { path: "/orders/{id}", method: "delete" as const };

  test("operations grouped by route: a folder per path, with a page per method", async () => {
    expect(await summaryOf({ shop }, { per: "operation", groupBy: "route" })).toEqual([
      operationPage("orders/id/get.md", "shop", "Get an order", getOrder),
      operationPage("orders/id/delete.md", "shop", "Delete an order", deleteOrder),
    ]);
  });

  test("`name` gives the file of each page, with the ID of its document in `this.id`", async () => {
    const out = await summaryOf(
      { shop },
      {
        per: "operation",
        name(output) {
          return `${this.id}/${output.type === "operation" ? output.item.method : "webhook"}`;
        },
      },
    );
    expect(out).toEqual([
      operationPage("shop/get.md", "shop", "Get an order", getOrder),
      operationPage("shop/delete.md", "shop", "Delete an order", deleteOrder),
    ]);
  });

  test("a page per tag takes its title from `x-displayName`, and `slugify` names its file", async () => {
    const out = await summaryOf(
      { shop },
      { per: "tag", slugify: (name) => name.toUpperCase().replaceAll(" ", "_") },
    );
    expect(out).toEqual([
      groupPage("ORDER_ITEMS.md", "shop", "Items of an order", [getOrder, deleteOrder]),
    ]);
  });

  test('`toPages` creates the pages of `per: "custom"`', async () => {
    const out = await summaryOf(
      { shop },
      {
        per: "custom",
        toPages(builder) {
          const { operations } = builder.extract();
          builder.create({
            type: "page",
            path: `${builder.id}.md`,
            schemaId: builder.id,
            info: { title: `All of ${builder.document.info?.title}` },
            operations: operations.map(({ path, method }) => ({ path, method })),
            webhooks: [],
          });
        },
      },
    );
    expect(out).toEqual([groupPage("shop.md", "shop", "All of Shop", [getOrder, deleteOrder])]);
  });
});

test("the description of an operation is the description of its page, and not in its body", async () => {
  const input = { museum: fixture("museum.yaml") };
  const hours = { path: "/museum-hours", method: "get" as const };
  const [page] = await summaryOf(input, { per: "operation" });
  expect(page).toEqual(
    operationPage(
      "getMuseumHours.md",
      "museum",
      "Get museum hours",
      hours,
      "Get upcoming museum operating hours",
    ),
  );
});

test("the dynamic source reads the documents on every read", async () => {
  let title = "Museum";
  const document = () => ({
    openapi: "3.1.0",
    info: { title, version: "1.0.0" },
    paths: { "/hours": { get: { operationId: "getHours", summary: "Hours" } } },
  });
  const load = vi.fn(document);
  const source = createOpenAPI({ input: { museum: load as never } }).dynamicSource({
    staleTime: 1000,
  });
  expect(source).toMatchObject({ staleTime: 1000 });

  const files = source.files as () => Promise<SourceFile[]>;
  const first = await files();
  expect(await files()).toEqual(first);
  title = "Museum 2";
  const changed = await files();
  expect(changed[0]!.data).toMatchObject({ title: "Hours" });
  expect(changed).not.toEqual(first);
  expect(load).toHaveBeenCalledTimes(3);
});
