// A port of `test/schema.test.tsx` of `shared-api`: the Schema UI and the Markdown of API pages render on the server.
import { expect, test } from "vitest";
import { createSSRApp, h, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { generateSchemaUI } from "@vuesho/api-docs/json-schema";
import { createPageComponents } from "@vuesho/api-docs/ui/components/defaults";
import { SchemaUI } from "@vuesho/api-docs/ui/components/schema";

const generated = generateSchemaUI({
  root: {
    type: "object",
    properties: {
      pet: {
        oneOf: [
          { title: "Cat", type: "object", properties: { meow: { type: "string" } } },
          { title: "Dog", type: "object", properties: { bark: { type: "string" } } },
        ],
      },
    },
  },
  renderMarkdown: (md) => md,
  renderCodeblock: () => null,
});

const render = (component: Component, props?: Record<string, unknown>) =>
  renderToString(createSSRApp(component, props));

test("renders the properties of body", async () => {
  const html = await render(SchemaUI, { rootId: "body", name: "body", as: "body", generated });

  expect(html).toContain('id="body"');
  expect(html).toContain("pet");
  expect(html).not.toContain("meow");
});

test("shows the first member of unions", async () => {
  const pet = generated.refs[generated.$root]!;
  if (pet.type !== "object") throw new Error("unexpected schema");
  const html = await render(SchemaUI, {
    rootId: "pet",
    name: "pet",
    as: "body",
    generated: { $root: pet.props[0]!.$type, refs: generated.refs },
  });

  expect(html).toContain("meow");
  expect(html).not.toContain("bark");
});

test("renders the root property with its type", async () => {
  const html = await render(SchemaUI, { rootId: "param", name: "param", generated });

  expect(html).toContain('id="param"');
  expect(html).toContain('aria-expanded="false"');
});

test("type labels carry their type in `data-type`", async () => {
  const typed = generateSchemaUI({
    root: {
      type: "object",
      properties: {
        name: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        id: { anyOf: [{ type: "string" }, { type: "integer" }] },
        size: { type: "integer", description: "In bytes." },
      },
    },
    renderMarkdown: (md) => md,
    renderCodeblock: () => null,
  });
  const html = await render(SchemaUI, {
    rootId: "body",
    name: "body",
    as: "body",
    generated: typed,
  });
  const types = [...html.matchAll(/data-type="(\w+)"/g)].map((match) => match[1]);

  expect(types).toEqual(["string", "array", "string", "or", "string", "integer", "integer"]);
});

test("renders Markdown text with GFM, with HTML as text and an image as a plain `img`", async () => {
  const { Markdown } = createPageComponents({});
  const md = "![flow](https://example.com/flow.png) <b>bold</b> ~~old~~";
  const html = await render(() => h(Markdown, { md }));

  expect(html).toContain('<img src="https://example.com/flow.png" alt="flow">');
  expect(html).toContain("&lt;b&gt;bold&lt;/b&gt;");
  expect(html).toContain("<s>old</s>");
});

test("renders the code blocks of Markdown through the code block of the page", async () => {
  const md = "```ts\nconst a = 1;\n```";
  const CodeBlock = (props: { lang: string; code: string }) =>
    h("pre", `${props.lang}: ${props.code}`);
  const { Markdown: PageMarkdown } = createPageComponents({ components: { CodeBlock } });
  expect(await render(() => h(PageMarkdown, { md }))).toContain("<pre>ts: const a = 1;</pre>");
});
