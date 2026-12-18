import { describe, expect, test, vi } from "vitest";
import { defineComponent, h, shallowRef, type PropType } from "vue";
import { renderToString } from "vue/server-renderer";
import { createContentPage, createContentSite, createTestApp } from "@vuesho/testing/app";
import { createGraphQLPage } from "../src/ui";
import {
  createGraphQLRenderer,
  OperationProvider,
  type OperationKind,
  type OperationLayoutProps,
  type TypeLayoutProps,
} from "../src/client";
import { OperationBar } from "../src/ui/operation/bar";
import { GraphQLSchemaView } from "../src/ui/schema-ui";
import { TypeDocs } from "../src/ui/type-docs";
import type { GraphQLPageItem } from "../src/pages/builder";
import { graphqlEntry } from "./entry";
import {
  CodeBlock,
  graphqlContent,
  renderPage,
  schemaData,
  sdl,
  text,
  withoutComments,
} from "./render";

const codeUsage = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("../src/ui/components/code-usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/ui/components/code-usage")>()),
  useCodeUsageId: () => shallowRef(codeUsage.id),
}));

const data = await schemaData();

const GraphQLPage = createGraphQLPage({
  components: { CodeBlock },
  typeLinks: (name) => `/docs/types/${name}`,
  operationLinks: (kind, name) => `/docs/${kind}/${name}`,
});

function render(
  items: GraphQLPageItem[],
  options: { showTitle?: boolean; Page?: ReturnType<typeof createGraphQLRenderer> } = {},
) {
  const { showTitle, Page = GraphQLPage } = options;
  return renderPage(Page, { schema: "store", items, showTitle, showDescription: true }, data);
}

const BarPage = createGraphQLRenderer({
  components: {
    SchemaUI: GraphQLSchemaView,
    TypeDocs,
    Operation: defineComponent({
      props: {
        kind: { type: String as PropType<OperationKind>, required: true },
        name: { type: String, required: true },
      },
      setup: (props) => () =>
        h(OperationProvider, { kind: props.kind, name: props.name }, () => h(OperationBar)),
    }),
  },
});

async function renderBar(kind: OperationKind, name: string, schema = sdl) {
  return renderPage(
    BarPage,
    { schema: "store", items: [{ type: "operation", kind, name }] },
    await schemaData(schema, {}, { types: { Customer: "/docs/types/Customer" }, operations: {} }),
  );
}

describe("the operation bar", () => {
  test("its signature", async () => {
    const html = withoutComments(await renderBar("query", "customer"));

    expect(text(html)).toBe("APIQUERYcustomer(id: ID!): Customer");
    expect(html).toMatch(
      /<a href="#arguments" class="group\/argument"><span class="[^"]*">id<\/span><span class="[^"]*">: ID!<\/span><\/a>/,
    );
    expect(html).toMatch(/<a href="#returns" class="[^"]*">Customer<\/a>/);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("/docs/types/");
  });

  test("a deprecated operation", async () => {
    expect(await renderBar("mutation", "legacyCreateOrder")).toContain(
      '<span class="line-through">legacyCreateOrder</span>',
    );
  });

  test("its directives in a row", async () => {
    const html = withoutComments(await renderBar("query", "orders"));

    expect(text(html)).toBe(
      "APIQUERYorders(filter: OrderFilter): [Order!]!Directives@auth(requires: ADMIN)",
    );
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*>@auth<span/);
  });

  test("the width of the signature on one line", async () => {
    const schema = `
      input SearchFilter { tag: String }
      enum SearchOrder { RELEVANCE NEWEST }
      type Query {
        search(term: String!, first: Int, after: String, filter: SearchFilter, orderBy: SearchOrder, includeArchived: Boolean): [String!]!
      }
    `;
    const html = await renderBar("query", "search", schema);
    const signature = text(html).slice("APIQUERY".length);

    expect(signature).toBe(
      "search(term: String!, first: Int, after: String, filter: SearchFilter, orderBy: SearchOrder, includeArchived: Boolean): [String!]!",
    );
    expect(html).toContain(`--signature:calc(${signature.length}ch + 3rem)`);
  });
});

describe("<GraphQLPage />", () => {
  test("the page of an operation", async () => {
    const html = withoutComments(
      await render([{ type: "operation", kind: "query", name: "orders" }]),
    );

    expect(html).toContain("List all orders.");
    expect(html).toContain("Arguments");
    expect(html).toContain('id="arguments.filter"');
    expect(html).toContain("Returns");
    expect(text(html)).toContain(
      "QUERYorders(filter: OrderFilter): [Order!]!Directives@auth(requires: ADMIN)",
    );
    expect(html).toContain('href="#returns"');
    expect(html).toContain('href="#arguments"');
    expect(text(html)).not.toContain("[Order!]!Returns");
    expect(text(html)).not.toContain("Returns[Order!]!");
    const popups = Array.from(html.matchAll(/aria-haspopup="dialog"[^>]*>(.*?)<\/button>/g), (m) =>
      text(m[1]!),
    );
    expect(popups).toEqual(["@auth(requires: ADMIN)", "SHIPPED", "CANCELLED"]);
    expect(html).not.toContain("/docs/types/");
    expect(html).not.toContain("Try in Playground");
  });

  test("a deprecated operation", async () => {
    for (const showTitle of [false, true]) {
      const html = withoutComments(
        await render([{ type: "operation", kind: "mutation", name: "legacyCreateOrder" }], {
          showTitle,
        }),
      );

      expect(html.split(">Deprecated<")).toHaveLength(2);
      expect(html).toContain("Use <code>createOrder</code> instead.");
    }
  });

  test("operations with titles", async () => {
    const html = await render(
      [
        { type: "operation", kind: "mutation", name: "legacyCreateOrder" },
        { type: "operation", kind: "mutation", name: "createOrder" },
      ],
      { showTitle: true },
    );

    expect(html).toContain('id="legacy-create-order"');
    expect(html).toContain('id="legacy-create-order.arguments"');
    expect(html).toContain('id="create-order.arguments"');
  });

  test("a generated example", async () => {
    const html = await render([{ type: "operation", kind: "query", name: "customer" }]);

    expect(html).toContain("Example Request");
    expect(html).toContain('<pre data-lang="graphql"><code>query Customer($id: ID!) {');
    expect(text(html)).toContain('Variables{\n  "id": "1"\n}');
    expect(html).toContain("Example Response");
  });

  test("the examples of the schema", async () => {
    const examples = {
      "query:customer": [
        {
          name: "Existing customer",
          description: "Returns the `name` only.",
          query: 'query Existing {\n  customer(id: "1") {\n    name\n  }\n}',
          response: { data: { customer: { name: "Ada" } } },
        },
        {
          name: "Missing customer",
          query: "query Missing($id: ID!) {\n  customer(id: $id) {\n    name\n  }\n}",
          variables: { id: "404" },
          response: { data: { customer: null } },
        },
      ],
    };
    const html = await renderPage(
      GraphQLPage,
      { schema: "store", items: [{ type: "operation", kind: "query", name: "customer" }] },
      await schemaData(sdl, examples),
    );

    expect(text(html)).toContain("Existing customer");
    expect(withoutComments(html)).toContain("Returns the <code>name</code> only.");
    expect(text(html)).toContain("query Existing {");
    expect(text(html)).toContain('"name": "Ada"');
    expect(text(html)).not.toContain("Variables");
  });

  test("the code of the selected language", async () => {
    codeUsage.id = "curl";
    try {
      const Page = createGraphQLPage({ components: { CodeBlock } });
      const html = await renderPage(
        Page,
        { schema: "store", items: [{ type: "operation", kind: "query", name: "customer" }] },
        {
          ...data,
          playground: {
            headers: { "content-type": "text/plain", Authorization: "Bearer <token>" },
          },
        },
      );

      expect(html).toContain('<pre data-lang="bash"><code>curl -X POST');
      expect(html).toContain("https://api.example.com/graphql");
      expect(html).toContain("Authorization: Bearer &lt;token&gt;");
      expect(html).not.toContain("text/plain");
      expect(html).not.toContain('data-lang="graphql"');
    } finally {
      codeUsage.id = null;
    }
  });

  test("a subscription shows its document only", async () => {
    codeUsage.id = "curl";
    try {
      const html = await render([
        { type: "operation", kind: "subscription", name: "orderUpdated" },
      ]);

      expect(html).toContain('<pre data-lang="graphql"><code>subscription OrderUpdated(');
      expect(html).not.toContain("curl -X POST");
      expect(text(html)).toContain("Example RequestGraphQL");
      expect(html).not.toContain('role="combobox"');
      expect(await render([{ type: "operation", kind: "query", name: "customer" }])).toContain(
        "curl -X POST",
      );
    } finally {
      codeUsage.id = null;
    }
  });

  test("the page of an object type", async () => {
    const html = withoutComments(
      await render([{ type: "type", kind: "object", name: "Customer" }]),
    );

    expect(html).toContain("A registered customer.");
    expect(text(html)).toContain("typeCustomer implements Node");
    expect(html).toContain('href="/docs/types/Node"');
    expect(html).toContain("Fields");
    for (const field of ["name", "email", "contact", "orders"]) {
      expect(html).toContain(field);
    }
    expect(html).not.toContain("unique identifier");
    expect(html).toMatch(/aria-current="page"[^>]*>fields</);
    expect(text(html)).toContain("Argumentsstatus, first");
    expect(text(html)).toContain("The customer's email address.Use contact instead.");
    expect(html).toContain('<pre data-lang="graphql"><code>type Customer implements Node {');
  });

  test("directives and enum values", async () => {
    const html = withoutComments(await render([{ type: "type", kind: "object", name: "Order" }]));

    expect(html).toMatch(
      /<button[^>]*>@auth<span class="text-fd-muted-foreground">\(requires: USER\)<\/span><\/button>/,
    );
    expect(html).toContain("Value in");
    expect(html).toMatch(/<code class="[^"]*">PENDING<\/code>/);
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*>SHIPPED<\/button>/);
    const cancelled = /<button([^>]*)>CANCELLED<\/button>/.exec(html);
    expect(cancelled?.[1]).toContain('aria-haspopup="dialog"');
    expect(cancelled?.[1]).toMatch(/class="[^"]*line-through[^"]*"/);
  });

  test("the page of an enum", async () => {
    const html = withoutComments(
      await render([{ type: "type", kind: "enum", name: "OrderStatus" }]),
    );

    expect(text(html)).toContain("enumOrderStatus");
    expect(html).toContain("Values");
    for (const value of ["PENDING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]) {
      expect(html).toContain(`>${value}</code>`);
    }
    expect(html).toContain("The order is on its way.");
    expect(html).toContain("Use <code>REFUNDED</code> instead.");
  });

  test("the pages of an interface, a union, an input and a scalar", async () => {
    const html = await render([
      { type: "type", kind: "interface", name: "Node" },
      { type: "type", kind: "union", name: "SearchResult" },
      { type: "type", kind: "input", name: "OrderFilter" },
      { type: "type", kind: "scalar", name: "DateTime" },
    ]);

    expect(html.split("Implemented by").length).toBe(2);
    expect(text(html)).toContain("unionSearchResult = Customer | Order");
    expect(html).toContain("Possible Types");
    expect(html).toContain("PENDING");
    expect(html).toContain('href="https://scalars.graphql.org/andimarek/date-time"');
    expect(html).toContain("Specification");
  });

  test("an input object with `@oneOf`", async () => {
    const html = await renderPage(
      GraphQLPage,
      {
        schema: "store",
        items: [{ type: "type", kind: "input", name: "OrderLookup" }],
        showDescription: true,
      },
      await schemaData(`
        "Look up an order."
        input OrderLookup @oneOf {
          id: ID
          number: Int
        }

        type Query {
          order(by: OrderLookup!): String
        }
      `),
    );

    expect(text(html)).toContain("inputOrderLookup @oneOf");
    expect(text(html)).toContain("Exactly one ofidnumber");
    expect(html).not.toContain("text-red-400");
  });

  test("the description of an operation follows its title, before the playground", async () => {
    const html = await renderPage(
      GraphQLPage,
      {
        schema: "store",
        items: [{ type: "operation", kind: "query", name: "orders" }],
        showDescription: true,
      },
      { ...data, playground: { url: "https://api.example.com/graphql" } },
    );
    const column = html.indexOf('<div class="min-w-0 flex-1 prose-no-margin">');
    const description = html.indexOf("List all orders.");

    expect(column).toBeGreaterThan(-1);
    expect(description).toBeGreaterThan(column);
    expect(description).toBeLessThan(html.indexOf("Try in Playground"));
  });

  test("the description of a type follows its title, before its definition", async () => {
    const html = await render([{ type: "type", kind: "object", name: "Customer" }]);
    const column = html.indexOf('<div class="min-w-0 flex-1 prose-no-margin">');
    const description = html.indexOf("A registered customer.");

    expect(column).toBeGreaterThan(-1);
    expect(description).toBeGreaterThan(column);
    expect(description).toBeLessThan(html.indexOf('<pre data-lang="graphql"><code>type Customer'));
  });

  test("the page of an operation with the playground of its schema", async () => {
    const Page = createGraphQLPage({ components: { CodeBlock } });
    const items: GraphQLPageItem[] = [{ type: "operation", kind: "query", name: "orders" }];
    const props = { schema: "store", items };
    const playground = { url: "https://api.example.com/graphql" };
    const html = await renderPage(Page, props, { ...data, playground });

    expect(text(html)).toContain("QUERYorders(filter: OrderFilter): [Order!]!");
    expect(html).toContain("Try in Playground");
    expect(await renderPage(Page, props, data)).not.toContain("Try in Playground");
  });

  test("a playground of your own takes the place of the bar", async () => {
    const Page = createGraphQLPage({
      components: {
        CodeBlock,
        Playground: defineComponent({
          props: { kind: String, name: String, operation: Object },
          setup: (props) => () => h("div", { id: "own" }, `${props.kind} ${props.name}`),
        }),
      },
    });
    const html = await renderPage(
      Page,
      { schema: "store", items: [{ type: "operation", kind: "query", name: "orders" }] },
      data,
    );

    expect(html).toContain('<div id="own">query orders</div>');
    expect(text(html)).not.toContain("QUERYorders(");
  });

  test("layouts of your own get the parts as slots", async () => {
    const OperationLayout = defineComponent({
      props: {
        operation: { type: Object as PropType<OperationLayoutProps["operation"]>, required: true },
        kind: { type: String as PropType<OperationLayoutProps["kind"]>, required: true },
      },
      setup:
        (props, { slots }) =>
        () =>
          h("section", { id: props.kind }, [slots.returns?.(), slots.arguments?.()]),
    });
    const TypeLayout = defineComponent({
      props: {
        type: { type: Object as PropType<TypeLayoutProps["type"]>, required: true },
        kind: { type: String as PropType<TypeLayoutProps["kind"]>, required: true },
      },
      setup:
        (props, { slots }) =>
        () =>
          h("section", { id: props.kind }, [slots.sdl?.()]),
    });
    const Page = createGraphQLPage({ components: { CodeBlock, OperationLayout, TypeLayout } });
    const html = withoutComments(
      await renderPage(
        Page,
        {
          schema: "store",
          items: [
            { type: "operation", kind: "query", name: "orders" },
            { type: "type", kind: "enum", name: "OrderStatus" },
          ],
        },
        data,
      ),
    );

    expect(html.indexOf("Returns")).toBeLessThan(html.indexOf("Arguments"));
    expect(html).not.toContain("Example Request");
    expect(html).toContain('<section id="query">');
    expect(html).toMatch(/<section id="enum"><figure><figcaption>SDL<\/figcaption>/);
  });
});

test("the links of a page lead to the pages in its language", async () => {
  const content = {
    ...graphqlContent({
      schema: "store",
      items: [{ type: "type", kind: "object", name: "Customer" }],
    }),
    url: "/de/api/objects/Customer",
  };
  const links = { types: { Order: "/api/objects/Order" }, operations: {} };
  const { app } = await createTestApp(
    createContentSite(graphqlEntry(createGraphQLPage({ components: { CodeBlock } }))),
    createContentPage(
      content,
      { "/_graphql/store.json": await schemaData(sdl, {}, links) },
      {
        lang: "de",
        site: {
          notFound: "/de/404",
          i18n: {
            locale: "de",
            defaultLanguage: "en",
            hideLocale: "never",
            languages: ["en", "de"],
            locales: [
              { locale: "en", name: "English" },
              { locale: "de", name: "Deutsch" },
            ],
          },
        },
      },
    ),
  );
  expect(await renderToString(app)).toContain('href="/de/api/objects/Order"');
});
