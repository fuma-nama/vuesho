import type { GraphQLObjectType } from "graphql";
import { describe, expect, test } from "vitest";
import { createGraphQLPage } from "../src/ui";
import { buildSchemaFromSDL } from "../src/schema/build";
import { getTypeUsages, getUnions } from "../src/schema/schema";
import { CodeBlock, renderPage, schemaData, sdl, withoutComments } from "./render";

const Page = createGraphQLPage({
  components: { CodeBlock },
  typeLinks: (type) => `/docs/types/${type}`,
  operationLinks: (kind, operation) => `/docs/${kind}/${operation}`,
});
const data = await schemaData();

/** The card of the usages on the page of a named type. */
async function renderUsages(name: string, schema = sdl): Promise<{ html: string; text: string }> {
  const html = withoutComments(
    await renderPage(
      Page,
      { schema: "store", items: [{ type: "type", kind: "object", name }] },
      schema === sdl ? data : await schemaData(schema),
    ),
  );
  const start = html.indexOf('<dl class="not-prose');
  const card = start === -1 ? "" : html.slice(start, html.indexOf("</dl>", start));

  return { html: card, text: card.replace(/<[^>]+>/g, "") };
}

describe("the usages of a type", () => {
  test("their card", async () => {
    const order = await renderUsages("Order");
    // The operations by kind and name, and the fields by parent and name.
    expect(order.text).toBe(
      "Member ofSearchResultReturned byQUERYordersMUTATIONcreateOrderMUTATIONlegacyCreateOrderSUBSCRIPTIONorderUpdatedField ofCustomer.orders",
    );
    expect(order.html).toContain('href="/docs/types/SearchResult"');
    expect(order.html).toContain('href="/docs/subscription/orderUpdated"');
    expect(order.html).toContain('href="/docs/types/Customer"');
    // A deprecated operation is struck through.
    expect(order.html).toMatch(
      /<code class="line-through"><a [^>]*href="\/docs\/mutation\/legacyCreateOrder"/,
    );
    expect(order.html.split("line-through")).toHaveLength(2);

    expect((await renderUsages("Node")).text).toBe(
      "Implemented byCustomerOrderReturned byQUERYnode",
    );
    expect((await renderUsages("OrderFilter")).text).toBe("Input forQUERYorders");
    // The fields of outputs and inputs.
    expect((await renderUsages("OrderStatus")).text).toBe(
      "Field ofOrder.statusOrderFilter.statusArgument ofCustomer.orders",
    );
    // `Role` is only referenced by the arguments of a directive.
    expect((await renderUsages("Role")).text).toBe("");
  });

  test("deprecated fields", async () => {
    const { html, text } = await renderUsages(
      "Money",
      `
      type Money { amount: Float! }
      type Order {
        total: Money! @deprecated(reason: "Use \`price\` instead.")
        price: Money!
      }
      type Query { order: Order }
    `,
    );

    expect(text).toBe("Field ofOrder.priceOrder.total");
    expect(html).toMatch(/<code class="line-through"><a [^>]*>Order<\/a>.total<\/code>/);
    expect(html.split("line-through")).toHaveLength(2);
  });

  test("a field is listed once when several of its arguments use the type", () => {
    const schema = buildSchemaFromSDL(`
      input Tag { name: String }
      type Item { tags(include: Tag, exclude: Tag): [String!] }
      type Query {
        search(include: Tag, exclude: Tag): [Item!]!
        count(tag: Tag): Int
      }
      union Result = Item
    `);

    expect(getTypeUsages(schema, "Tag")).toEqual({
      returnedBy: [],
      memberOf: [],
      inputFor: [
        { kind: "query", name: "count" },
        { kind: "query", name: "search" },
      ],
      argumentOf: [{ parent: "Item", field: "tags" }],
    });
    const item = schema.getType("Item") as GraphQLObjectType;
    expect(getUnions(schema, item)).toEqual([schema.getType("Result")]);
  });
});
