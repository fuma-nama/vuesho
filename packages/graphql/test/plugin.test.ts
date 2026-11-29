import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createSite, recommendedPreset, type Source } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { badgeVariants } from "@vuesho/api-docs/ui/components/badge";
import { createContentApp } from "@vuesho/testing/app";
import { fetchContent, fetchSentPage, serve } from "@vuesho/testing/serve";
import { createGraphQL, graphqlPlugin, type GraphQLPageProps } from "../src";
import type { GraphQLSchemaData } from "../src/route";
import { KindLabel } from "../src/ui/components/badge";
import { getKindColor } from "../src/ui/components/badge/colors";
import { examplesFile, graphqlEntry, storeFile } from "./render";

/** A schema whose descriptions are Markdown, HTML and expressions of the template syntax. */
const notes = `
"""
The **notes** API.

- one
- two
"""
type Note {
  "The text, in \`Markdown\`."
  text: String!
}

type Query {
  "Lists **notes** <script>alert(1)</script> by {{ owner }}."
  notes: [Note!]!
  "A note by its ID."
  note(id: ID!): Note
}
`;

function siteOf(
  options: {
    dynamic?: boolean;
    base?: string;
    i18n?: boolean;
    badges?: boolean;
    includeTypes?: boolean;
  } = {},
) {
  const graphql = createGraphQL({
    input: { store: storeFile, notes },
    examples: { store: [examplesFile] },
  });
  const sourceOptions = {
    baseDir: "api",
    includeTypes: options.includeTypes,
  };
  const source = options.dynamic
    ? graphql.dynamicSource(sourceOptions)
    : graphql.staticSource(sourceOptions);
  return async () => {
    const content = (await source) as Source;
    const app = createSite(
      content,
      options.i18n
        ? { i18n: defineI18n({ languages: ["en", "de"], defaultLanguage: "en" }) }
        : undefined,
    ).plugins(graphqlPlugin({ badges: options.badges }), recommendedPreset());
    return serve(app, { base: options.base });
  };
}

describe("a static source", async () => {
  const get = await siteOf({ includeTypes: true })();

  test("a page has the body of the theme, with the props of its items, its data and its table of contents", async () => {
    const content = await fetchContent(get, "/api/queries/orders");
    expect(content.pageData).toMatchObject({
      title: "Orders",
      description: "List all orders.",
      full: true,
    });
    expect(content.data).toEqual({
      title: "Orders",
      description: "List all orders.",
      full: true,
    });
    expect(content.body).toEqual({
      type: "graphql",
      props: {
        schema: "store",
        items: [{ type: "operation", kind: "query", name: "orders" }],
        showDescription: false,
      } satisfies GraphQLPageProps,
    });
    expect(content.pageData.dataRoutes).toEqual(["/_graphql/store.json"]);
    expect(content.toc).toEqual([]);
  });

  test("each schema has a shared data route, which a build generates", async () => {
    const value = (await (await get("/_graphql/store.json")).json()) as GraphQLSchemaData;
    expect(Object.keys(value)).toEqual(["sdl", "examples", "links"]);
    expect(value.sdl).toBe(readFileSync(storeFile, "utf8"));
    expect(value.examples["query:customer"]?.map((example) => example.name)).toEqual([
      "Customer With Orders",
      "Customer Name",
    ]);

    const { files } = await get.build();
    expect(files.has("/_graphql/store.json")).toBe(true);
    expect(files.has("/_graphql/notes.json")).toBe(true);
  });

  test("the links of a schema lead to the pages of its types and operations", async () => {
    const linksOf = async (id: string) =>
      ((await (await get(`/_graphql/${id}.json`)).json()) as GraphQLSchemaData).links;
    const store = await linksOf("store");
    expect(store.operations).toMatchObject({
      "query:orders": "/api/queries/orders",
      "mutation:createOrder": "/api/mutations/createOrder",
    });
    expect(store.types).toMatchObject({
      Order: "/api/objects/Order",
      OrderStatus: "/api/enums/OrderStatus",
    });
    // The pages of another schema have links of their own.
    expect(store.types.Note).toBeUndefined();
    const notes = await linksOf("notes");
    expect(notes.operations["query:notes"]).toBe("/api/queries/notes");
    expect(notes.types.Note).toBe("/api/objects/Note");
  });

  test("the page tree has the badges of the operations, and a line through deprecated ones", async () => {
    const site = await get.siteData();
    const names: Record<string, string> = {};
    const visit = (nodes: { type: string; url?: string; name: string; children?: unknown[] }[]) => {
      for (const node of nodes) {
        if (node.url) names[node.url] = node.name;
        if (node.children) visit(node.children as never);
      }
    };
    visit((site.tree.data as { children: never[] }).children);
    // The badge is `KindLabel`, as on a page.
    const label = (kind: string) =>
      renderToString(h(KindLabel, { kind, class: "ms-auto text-xs text-nowrap" }));

    expect(names["/api/queries/orders"]).toBe(`<!--[-->Orders ${await label("query")}<!--]-->`);
    expect(names["/api/mutations/legacyCreateOrder"]).toBe(
      `<!--[--><span class="fd-page-tree-item-name line-through">Legacy Create Order</span> ${await label("mutation")}<!--]-->`,
    );
    expect(names["/api/subscriptions/orderUpdated"]).toBe(
      `<!--[-->Order Updated ${await label("subscription")}<!--]-->`,
    );
    // The pages of types have no badge.
    expect(names["/api/objects/Order"]).toBe("Order");
  });

  test("the stylesheet of the plugin lists the classes of every badge, which the sidebar of any page shows", async () => {
    const site = await get.siteData();
    const classes = new Set(
      [
        ...[...JSON.stringify(site.tree).matchAll(/class=\\"([^"\\]+)\\"/g)].map(([, own]) => own!),
        ...["query", "mutation", "subscription"].map((kind) =>
          badgeVariants({ color: getKindColor(kind) }),
        ),
      ].flatMap((own) => own.split(" ")),
    );
    classes.delete("fd-page-tree-item-name");
    // The stylesheet of the plugin imports the lists of `@vuesho/graphql` and `@vuesho/api-docs`, which the build of
    // a site compiles.
    const listed = new Set(
      ["../dist/classes.css", "../../api-docs/dist/classes.css"].flatMap((file) =>
        (
          JSON.parse(
            /@source inline\((".*")\)/.exec(
              readFileSync(new URL(file, import.meta.url), "utf8"),
            )![1]!,
          ) as string
        ).split(" "),
      ),
    );
    for (const name of classes) expect(listed, name).toContain(name);
  });

  test("the Markdown of a page and `llms-full.txt` have the items, with their types and examples", async () => {
    const markdown = await (await get("/api/queries/customer.md")).text();
    expect(markdown).toContain("# Customer\n\nLook up a customer by its ID.");
    expect(markdown).toContain("```graphql\ntype Query {\n  customer(id: ID!): Customer\n}\n```");
    expect(markdown).toContain("### Customer With Orders");

    const type = await (await get("/api/objects/Order.md")).text();
    expect(type).toContain("- Returned by: `Query.orders`, `Mutation.createOrder`");

    const full = await (await get("/llms-full.txt")).text();
    expect(full).toContain("customer(id: ID!): Customer");
  });
});

test("the search records have the descriptions of the operations and of the fields", async () => {
  const get = await siteOf({ dynamic: true, includeTypes: true })();
  const search = async (query: string) => (await get.search(query)) as { url: string }[];
  expect((await search("ISO-8601")).map((record) => record.url)).toContain("/api/scalars/DateTime");
  expect((await search("contact")).map((record) => record.url)).toContain("/api/objects/Customer");
});

test("the description of an operation is the description of its page, which its Markdown has under the title", async () => {
  const get = await siteOf()();
  const content = await fetchContent(get, "/api/queries/orders");
  expect(content.data).toHaveProperty("description", "List all orders.");
  expect(content.body).toMatchObject({ props: { showDescription: false } });
  expect(await (await get("/api/queries/orders.md")).text()).toContain(
    "# Orders\n\nList all orders.",
  );
});

test("`badges: false` leaves the page tree as the source gives it", async () => {
  const get = await siteOf({ badges: false })();
  const site = await get.siteData();
  expect(JSON.stringify(site.tree.data)).toContain('"name":"Legacy Create Order"');
  expect(JSON.stringify(site.tree.data)).not.toContain("line-through");
});

test("the links are paths of the site, which `Link` gives the base path", async () => {
  const get = await siteOf({ base: "/base/" })();
  const { links } = (await (await get("/base/_graphql/store.json")).json()) as GraphQLSchemaData;
  expect(links.operations["query:orders"]).toBe("/api/queries/orders");
});

test("the pages are in every language, and the links are their paths without a language", async () => {
  const get = await siteOf({ i18n: true, includeTypes: true })();
  const content = await fetchContent(get, "/de/api/queries/orders");
  expect(content.body).toMatchObject({ props: { schema: "store" } });
  expect(content.pageData.dataRoutes).toEqual(["/_graphql/store.json"]);
  // The page localizes them, as the render tests check.
  const { links } = (await (await get("/_graphql/store.json")).json()) as GraphQLSchemaData;
  expect(links.types.Order).toBe("/api/objects/Order");
});

test("the schemas of two `createGraphQL()` that share an ID render on the pages of their own sources, with their own links", async () => {
  const named = (name: string) =>
    `type Query { hello: ${name}Result }\ntype ${name}Result { text: String }`;
  const one = createGraphQL({ input: { api: named("One") } });
  const two = createGraphQL({ input: { api: named("Two") } });
  const get = serve(
    createSite({
      one: await one.staticSource({ baseDir: "one", includeTypes: true }),
      two: await two.staticSource({ baseDir: "two", includeTypes: true }),
    }).plugins(graphqlPlugin(), recommendedPreset()),
  );
  for (const [name, own, other] of [
    ["one", "One", "Two"],
    ["two", "Two", "One"],
  ] as const) {
    const page = await fetchSentPage(get, `/${name}/queries/hello`);
    expect(page.content.body).toMatchObject({ props: { schema: "api", source: name } });
    const route = `/_graphql/${name}/api.json`;
    expect(page.content.pageData.dataRoutes).toEqual([route]);
    expect((page.data[route] as GraphQLSchemaData).links).toEqual({
      operations: { "query:hello": `/${name}/queries/hello` },
      types: { [`${own}Result`]: `/${name}/objects/${own}Result` },
    });
    const { app } = await createContentApp(graphqlEntry(), page.content, page.data);
    const html = await renderToString(app);
    expect(html).toContain(`${own}Result`);
    expect(html).not.toContain(`${other}Result`);
  }
  const { files } = await get.build();
  expect([...files.keys()].filter((file) => file.startsWith("/_graphql/")).sort()).toEqual([
    "/_graphql/one/api.json",
    "/_graphql/two/api.json",
  ]);
});

test("the playground of `createGraphQL()` reaches the data of its schemas, with the base path on a path of the site", async () => {
  const playgroundOf = async (playground: object, base: string) => {
    const graphql = createGraphQL({ input: { store: storeFile }, playground });
    const source = await graphql.staticSource({ baseDir: "api" });
    const get = serve(createSite(source).plugins(graphqlPlugin()), { base });
    const data = (await (await get(`${base}/_graphql/store.json`)).json()) as GraphQLSchemaData;
    return data.playground;
  };

  expect(
    await playgroundOf({ url: "/api/graphql", subscriptionUrl: "/api/graphql" }, "/docs"),
  ).toEqual({
    url: "/docs/api/graphql",
    subscriptionUrl: "/docs/api/graphql",
  });
  const remote = {
    url: "https://api.example.com/graphql",
    allowUrlEdit: false,
    headers: { "X-Client": "docs" },
  };
  expect(await playgroundOf(remote, "/docs")).toEqual(remote);
});
