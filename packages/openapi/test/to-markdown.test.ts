import { expect, test } from "vitest";
import { createSite, recommendedPreset, type Site } from "vuesho/config";
import { createFetchHandler } from "vuesho/server";
import { createOpenAPI, openapiPlugin } from "../src";
import type { Document } from "../src/types";

/** The server of a site, which a test requests as a browser does. */
function serve(site: Site) {
  const fetch = createFetchHandler({ site });
  return (path: string, init?: RequestInit) => fetch(new Request(`http://localhost${path}`, init));
}

/** A document with the parts of an operation that the other tests of the Markdown leave out. */
const shop: Document = {
  openapi: "3.2.0",
  info: { title: "Shop", version: "1.0.0" },
  servers: [{ url: "https://shop.example.com" }],
  tags: [{ name: "orders", description: "The orders of a customer." }],
  components: {
    securitySchemes: {
      key: { type: "apiKey", in: "header", name: "X-Key", description: "A key of the dashboard." },
      bearer: { type: "http", scheme: "bearer" },
      oauth: {
        type: "oauth2",
        flows: {
          clientCredentials: {
            tokenUrl: "/token",
            scopes: { "orders:read": "", "orders:write": "" },
          },
        },
      },
      oidc: { type: "openIdConnect", openIdConnectUrl: "https://id.example.com/.well-known" },
    },
    schemas: {
      Order: {
        type: "object",
        required: ["id", "item"],
        properties: {
          id: { type: "string", readOnly: true },
          item: { type: "string" },
          note: { type: "string", writeOnly: true },
        },
      },
    },
  },
  paths: {
    "/orders/{orderId}": {
      servers: [{ url: "https://eu.shop.example.com", description: "In the EU" }],
      parameters: [{ name: "orderId", in: "path", required: true, schema: { type: "string" } }],
      get: {
        operationId: "getOrder",
        summary: "Get an order",
        tags: ["orders"],
        security: [{ key: [], bearer: [] }, { oauth: ["orders:read"] }, { oidc: [] }],
        parameters: [
          {
            name: "X-Trace",
            in: "header",
            deprecated: true,
            schema: { type: "string", description: "An ID to trace the request." },
          },
        ],
        responses: {
          "200": {
            description: "The order.",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Order" } } },
          },
          "404": { description: "No such order.", content: { "text/plain": {} } },
        },
      },
      put: {
        operationId: "replaceOrder",
        summary: "Replace an order",
        tags: ["orders"],
        security: [{ oauth: ["orders:write"] }],
        requestBody: {
          description: "The new order.",
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/Order" } },
            "application/xml": { schema: { type: "string" } },
          },
        },
        responses: { "204": { description: "Replaced." } },
      },
    },
  },
};

test("the Markdown of the page of a tag: the servers, auth, parameters and bodies of several media types of its operations", async () => {
  const openapi = createOpenAPI({ input: { shop } });
  const source = await openapi.staticSource({ per: "tag" });
  const get = serve(createSite(source).plugins(openapiPlugin(), recommendedPreset()));
  const markdown = await (await get("/orders.md")).text();
  // The description of the tag stays the description of its page, since it isn't an item of the body.
  expect(markdown).toBe(`# Orders

The orders of a customer.

## Get an order

\`GET /orders/{orderId}\`

### Servers

- \`https://eu.shop.example.com\`: In the EU

### Authorization

One of:

- All of:
  - \`key\` (apiKey in header \`X-Key\`): A key of the dashboard.
  - \`bearer\` (http bearer)
- \`oauth\` (oauth2 (clientCredentials)) with the scopes \`orders:read\`
- \`oidc\` (openIdConnect \`https://id.example.com/.well-known\`)

### Path Parameters

- \`orderId\` (\`string\`, required)

### Header Parameters

- \`X-Trace\` (\`string\`, deprecated): An ID to trace the request.

### Responses

#### 200

The order.

- \`application/json\`: \`GetOrderResponse200\`

#### 404

No such order.

- \`text/plain\`

#### Types

\`\`\`ts
export type GetOrderResponse200 = Order;

export interface Order {
  readonly id: string;
  item: string;
}
\`\`\`

## Replace an order

\`PUT /orders/{orderId}\`

### Servers

- \`https://eu.shop.example.com\`: In the EU

### Authorization

- \`oauth\` (oauth2 (clientCredentials)) with the scopes \`orders:write\`

### Path Parameters

- \`orderId\` (\`string\`, required)

### Request Body

The new order.

- \`application/json\`: \`ReplaceOrderRequestBodyJson\`
- \`application/xml\`: \`ReplaceOrderRequestBodyXml\`

\`\`\`ts
export type ReplaceOrderRequestBody = ReplaceOrderRequestBodyJson | ReplaceOrderRequestBodyXml;

export type ReplaceOrderRequestBodyJson = Order;

export type ReplaceOrderRequestBodyXml = string;

export interface Order {
  item: string;
  note?: string;
}
\`\`\`

### Responses

#### 204

Replaced.
`);
});

test("the Markdown of a requirement of several schemes lists each scheme with its description", async () => {
  const document: Document = {
    ...shop,
    paths: {
      "/orders": {
        get: {
          operationId: "listOrders",
          summary: "List orders",
          tags: ["orders"],
          security: [{ key: [], bearer: [] }],
          responses: { "204": { description: "No orders." } },
        },
      },
    },
  };
  const openapi = createOpenAPI({ input: { shop: document } });
  const source = await openapi.staticSource({ per: "tag" });
  const get = serve(createSite(source).plugins(openapiPlugin(), recommendedPreset()));
  const markdown = await (await get("/orders.md")).text();
  expect(markdown).toContain(`### Authorization

All of:

- \`key\` (apiKey in header \`X-Key\`): A key of the dashboard.
- \`bearer\` (http bearer)

`);
});
