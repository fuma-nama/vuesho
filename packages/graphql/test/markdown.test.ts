import { fileURLToPath } from "node:url";
import path from "node:path";
import { expect, test } from "vitest";
import { createGraphQL, graphqlPlugin, type GraphQLSourceOptions } from "../src";
import { buildSchemaFromSDL } from "../src/schema/build";
import { toMarkdown } from "../src/pages/to-markdown";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const server = createGraphQL({
  input: { store: path.join(cwd, "./fixtures/store.graphql") },
  examples: [path.join(cwd, "./fixtures/examples.graphql")],
});

/** The Markdown of a page, as `getPageText` of the plugin gives it. */
async function getText(filePath: string, options?: GraphQLSourceOptions) {
  const files = await server.staticSource(options).files();
  const file = files.find((item) => item.path === filePath)!;
  const plugin = graphqlPlugin() as unknown as {
    getPageText: (page: { data: object }) => string;
  };
  return plugin.getPageText({ data: file.data });
}

// The description of the operation is the one of the page, which the Markdown of the page puts under its title.
test("the page of an operation", async () => {
  await expect(await getText("queries/customer.md")).toMatchFileSnapshot(
    "./out/markdown/operation.md.snap",
  );
  expect(await getText("queries/customer.md")).not.toContain("Look up a customer by its ID.");
});

test("the page of a type", async () => {
  await expect(await getText("objects/Customer.md", { includeTypes: true })).toMatchFileSnapshot(
    "./out/markdown/type.md.snap",
  );
});

test("the page of a whole schema", async () => {
  await expect(await getText("store.md", { per: "file" })).toMatchFileSnapshot(
    "./out/markdown/file.md.snap",
  );
});

test("the types of the page of a whole schema", async () => {
  const text = await getText("store.md", {
    per: "file",
    includeTypes: (type) => type.name === "OrderStatus",
  });

  // The SDL has the description of a type.
  expect(text).toContain(
    '## OrderStatus\n\n```graphql\n"The status of an order."\nenum OrderStatus {',
  );
});

test("a code block outlasts the fences of a description", () => {
  const schema = buildSchemaFromSDL(`
"""
Call it like:
\`\`\`js
item()
\`\`\`
"""
type Item {
  id: ID
}

type Query {
  item: Item
  ok: Boolean
}`);
  const text = toMarkdown(
    {
      items: [
        { type: "operation", kind: "query", name: "item" },
        { type: "operation", kind: "query", name: "ok" },
      ],
    },
    schema,
  );

  expect(text).toContain(
    '## Types\n\n````graphql\n"""\nCall it like:\n```js\nitem()\n```\n"""\ntype Item {',
  );
  // A built-in scalar describes GraphQL itself.
  expect(text).toContain("## Returns\n\n`Boolean`\n\n");
});

test("arguments with defaults and deprecations", () => {
  const schema = buildSchemaFromSDL(`
type Query {
  items(
    "Page size."
    first: Int = 10
    "The cursor"
    after: String @deprecated(reason: "Use \`cursor\` instead.")
    cursor: String
  ): [String!]!
}`);
  const text = toMarkdown({ items: [{ type: "operation", kind: "query", name: "items" }] }, schema);

  expect(text).toContain(`## Arguments

- \`first\` (\`Int\`, default \`10\`): Page size.
- \`after\` (\`String\`): The cursor. Deprecated: Use \`cursor\` instead.
- \`cursor\` (\`String\`)`);
});
