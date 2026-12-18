import { fileURLToPath } from "node:url";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createGraphQL, graphqlPlugin } from "../src";
import { loadExamples } from "../src/examples/load";
import { loadSchema } from "../src/schema/load";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const schemaFile = path.join(cwd, "./fixtures/store.graphql");
const examplesFile = path.join(cwd, "./fixtures/examples.graphql");

async function load(input: string[], sdl = schemaFile) {
  return (await loadExamples(input, { store: await loadSchema(sdl) })).store!;
}

const store = await load([examplesFile]);
const [customerWithOrders, customerName] = store["query:customer"]!;
const [dashboard] = store["query:search"]!;
const [nodeById] = store["query:node"]!;

describe("loadExamples", () => {
  test("the examples of the root fields their named operations select", () => {
    expect(Object.keys(store)).toEqual([
      "query:customer",
      "query:search",
      "query:orders",
      "query:node",
    ]);
    expect(customerWithOrders!.name).toBe("Customer With Orders");
    expect(customerName!.name).toBe("Customer Name");
    expect(store["query:orders"]).toEqual([dashboard]);
  });

  test("descriptions from the comment lines right above operations", () => {
    expect(customerWithOrders!.description).toBe(
      "A customer with their latest orders.\n\n- `first` limits the orders",
    );
    expect(dashboard!.description).toBe("Search results with the pending orders.");
    expect(customerName!.description).toBeUndefined();
  });

  test("the descriptions of operations come before comments", () => {
    expect(nodeById!.description).toBe("Any node by its ID, **as a customer**.");
  });

  test("comment descriptions keep the indentation of Markdown code", async () => {
    const store = await load([
      `#
#     npm run generate
#     npm run preview
query Preview { orders { id } }`,
    ]);

    expect(store["query:orders"]![0]!.description).toBe(
      "    npm run generate\n    npm run preview",
    );
  });

  test("default values become variables", () => {
    expect(customerWithOrders!.variables).toEqual({ id: "cus_42", first: 3 });
    expect(customerWithOrders!.query).toContain(
      "query CustomerWithOrders($id: ID!, $first: Int) {",
    );
    expect(dashboard!.variables).toEqual({ term: "string" });
  });

  test("a default, which the query leaves out, can't be what fills a required argument", async () => {
    const sdl = "type Query { total(limit: Int!): Int }";
    await expect(
      load(["query Total($limit: Int = 5) { total(limit: $limit) }"], sdl),
    ).rejects.toThrow(
      'Invalid GraphQL example in GraphQL text:\n\nIn schema "store":\n\nVariable "$limit" of type "Int" used in position expecting type "Int!". Defaults are example values and left out of the query, so declare the variable non-null.',
    );

    const [example] = (await load(["query Total($limit: Int! = 5) { total(limit: $limit) }"], sdl))[
      "query:total"
    ]!;
    expect(example!.query).toContain("query Total($limit: Int!) {");
    expect(example!.variables).toEqual({ limit: 5 });
  });

  test("fragments and aliases", () => {
    expect(customerWithOrders!.response).toEqual({
      data: {
        customer: {
          name: "string",
          recent: [{ id: "1", total: 10.5, customer: { id: "1", name: "string" } }],
        },
      },
    });
  });

  test("an abstract type is sampled as the first type its selection targets", () => {
    expect(dashboard!.response).toEqual({
      data: {
        __typename: "Query",
        search: [{ __typename: "Order", status: "PENDING" }],
        pending: [{ id: "1" }],
      },
    });
    expect(nodeById!.response).toEqual({
      data: { node: { __typename: "Customer", id: "1", name: "string" } },
    });
  });

  test("descriptions aren't printed in queries", async () => {
    const store = await load([
      `"""The name."""
query Described("The ID." $id: ID! = "cus_42") {
  customer(id: $id) {
    ...Name
  }
}

"""Fields of a name."""
fragment Name on Customer {
  name
}`,
    ]);

    expect(store["query:customer"]![0]!.query).toBe(
      "query Described($id: ID!) {\n  customer(id: $id) {\n    ...Name\n  }\n}\n\nfragment Name on Customer {\n  name\n}",
    );
  });

  test("root fields take arguments as the variables of their names", async () => {
    await expect(load(['query Literal { customer(id: "cus_42") { name } }'])).rejects.toThrow(
      'Invalid GraphQL example in GraphQL text:\n\nIn schema "store":\n\n"Literal" passes "cus_42" to "id" of Query.customer, use $id so the playground can edit it.',
    );
    await expect(
      load(["query Other($customerId: ID!) { customer(id: $customerId) { name } }"]),
    ).rejects.toThrow(
      '"Other" passes $customerId to "id" of Query.customer, use $id so the playground can edit it.',
    );
    await expect(
      load([
        "query Aliases($id: ID!, $other: ID!) { first: customer(id: $id) { name } second: customer(id: $other) { name } }",
      ]),
    ).rejects.toThrow('"Aliases" passes $other to "id" of Query.customer');

    const store = await load([
      "query Aliased($id: ID!) { someone: customer(id: $id) { orders(first: 3) { id } } }",
    ]);
    expect(store["query:customer"]![0]!.name).toBe("Aliased");
  });

  test("invalid operations", async () => {
    await expect(load(['query Typo { custmer(id: "1") { name } }'])).rejects.toThrow(
      'Cannot query field "custmer" on type "Query". Did you mean "customer"?',
    );
    await expect(
      load(["query Cycle { ...A } fragment A on Query { ...B } fragment B on Query { ...A }"]),
    ).rejects.toThrow('Cannot spread fragment "A" within itself via "B".');
    await expect(load(["query Typename { __typename }"])).rejects.toThrow(
      '"Typename" selects no root field of the listed schemas.',
    );
    await expect(load(['query { customer(id: "1") { name } }'])).rejects.toThrow(
      "Invalid GraphQL example in GraphQL text:\n\nExample operations must be named.",
    );
    await expect(load(["query A { orders { id } } query A { orders { total } }"])).rejects.toThrow(
      'There can be only one operation named "A".',
    );
    await expect(load(["query Broken {"])).rejects.toThrow("Syntax Error");
  });
});

describe("the examples of several schemas", () => {
  const input = { a: "type Query { a: String }", b: "type Query { b: String }" };
  const examplesOf = async (examples: string[] | Record<string, string[]>) => {
    const all = await createGraphQL({ input, examples }).getAll();
    return { a: all.a!.examples, b: all.b!.examples };
  };

  test("an operation of a list belongs to the schemas it is valid in, and fails when valid in none", async () => {
    const shared = await createGraphQL({
      input: {
        a: "type Query { item: A } type A { x: Int }",
        b: "type Query { item: B } type B { x: Int }",
      },
      examples: ["query X { item { x } }"],
    }).getAll();
    expect(shared.a!.examples["query:item"]![0]!.name).toBe("X");
    expect(shared.b!.examples["query:item"]![0]!.name).toBe("X");

    const examples = await examplesOf(["query A { a }\nquery B { b }"]);
    expect(Object.keys(examples.a)).toEqual(["query:a"]);
    expect(Object.keys(examples.b)).toEqual(["query:b"]);
    await expect(examplesOf(["query C { c }"])).rejects.toThrow(
      'Invalid GraphQL example in GraphQL text:\n\nIn schema "a":\n\nCannot query field "c" on type "Query".',
    );
    await expect(examplesOf(["query C { c }"])).rejects.toThrow('In schema "b":');
    const graphql = createGraphQL({ input, examples: ["query A { a }"] });
    expect(Object.keys((await graphql.get("a")).examples)).toEqual(["query:a"]);
  });

  test("the documents of a record belong to their schema", async () => {
    const examples = await examplesOf({ a: ["query A { a }"] });

    expect(examples.a["query:a"]![0]!.name).toBe("A");
    expect(examples.b).toEqual({});
    await expect(examplesOf({ a: ["query B { b }"] })).rejects.toThrow(
      'Cannot query field "b" on type "Query".',
    );
    expect(() => createGraphQL({ input, examples: { c: ["query A { a }"] } })).toThrow(
      'The schema "c" of `examples` isn\'t in `input`',
    );
  });
});

describe("the sources", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("the pages have the examples of their schema", async () => {
    const server = createGraphQL({ input: { store: schemaFile }, examples: [examplesFile] });
    const files = await server.staticSource().files();
    const plugin = graphqlPlugin() as unknown as {
      getPageText: (page: { data: object }) => string;
    };
    const textOf = (filePath: string) =>
      plugin.getPageText({ data: files.find((file) => file.path === filePath)!.data });

    expect(textOf("queries/customer.md")).toContain("Customer With Orders");
    expect(textOf("queries/customer.md")).toContain("Customer Name");
    expect(textOf("mutations/createOrder.md")).not.toContain("Customer Name");
  });

  test("a static source reads the documents once, and a dynamic one on each read", async () => {
    const fetch = vi.fn(async () => new Response("query Hello { hello }"));
    vi.stubGlobal("fetch", fetch);
    const options = {
      input: { api: "type Query { hello: String }" },
      examples: ["https://example.com/examples.graphql"],
    };

    const server = createGraphQL(options);
    await server.staticSource().files();
    await server.staticSource().files();
    expect(fetch).toHaveBeenCalledTimes(1);

    const dynamic = createGraphQL(options).dynamicSource();
    const first = await dynamic.files({});
    const second = await dynamic.files({});
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(second).toEqual(first);
  });

  test("the errors name the document", async () => {
    vi.stubGlobal("fetch", async () => new Response("query Typo { helo }"));
    const server = createGraphQL({
      input: { api: "type Query { hello: String }" },
      examples: ["https://example.com/examples.graphql"],
    });

    await expect(server.staticSource().files()).rejects.toThrow(
      "Invalid GraphQL example in https://example.com/examples.graphql:",
    );
  });
});
