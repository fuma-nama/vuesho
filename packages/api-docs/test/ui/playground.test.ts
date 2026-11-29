// A port of `test/playground.test.tsx` of `shared-api`: the fields of the playground render on the server.
import { expect, test } from "vitest";
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { dereferenceBundledDocument, type JsonSchema } from "@vuesho/api-docs/json-schema";
import { StfProvider, useStf } from "@vuesho/stf";
import { FieldRows } from "@vuesho/api-docs/ui/components/playground/fields";
import { SchemaProvider } from "@vuesho/api-docs/ui/components/playground/schema";

/** Renders the fields of `schema` on the server, in a form of `defaultValues`, without the comments of fragments. */
async function renderFields(schema: JsonSchema, defaultValues: Record<string, unknown>) {
  const Harness = defineComponent({
    setup() {
      const stf = useStf({ defaultValues });
      return () =>
        h(StfProvider, { value: stf }, () =>
          h(SchemaProvider, { docRoot: {}, writeOnly: true, readOnly: false }, () =>
            h(FieldRows, { entry: { fieldName: ["body"], name: "body", schema } }),
          ),
        );
    },
  });
  const html = await renderToString(createSSRApp(Harness));
  return html.replaceAll(/<!--[^]*?-->/g, "");
}

test("renders playground fields of circular schemas", async () => {
  const bundled = {
    openapi: "3.1.0",
    components: {
      schemas: {
        Planet: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string" },
            // Union types trigger the validation of the schema in `useFieldInfo`.
            description: { type: ["string", "null"] },
            satellites: {
              type: "array",
              items: { $ref: "#/components/schemas/Satellite" },
            },
          },
        },
        Satellite: {
          type: "object",
          properties: {
            name: { type: "string" },
            planet: { $ref: "#/components/schemas/Planet" },
          },
        },
      },
    },
  };
  const doc = dereferenceBundledDocument(bundled).dereferenced as typeof bundled;

  const html = await renderFields(doc.components.schemas.Planet as JsonSchema, {
    body: { name: "Mars" },
  });
  expect(html).toContain("satellites");
  expect(html).not.toContain("$ref-value");
});

test("renders a union of const members as one select labelled by their titles", async () => {
  const schema: JsonSchema = {
    type: "object",
    properties: {
      project: {
        type: "string",
        oneOf: [
          { const: "prj_1", title: "Docs Site" },
          { const: "prj_2", title: "Mobile App" },
        ],
      },
    },
  };

  const html = await renderFields(schema, { body: { project: "prj_2" } });
  expect(html).not.toContain('aria-label="Type"');
  expect(html).toMatch(/id="_body\._project"[^>]*>(?:<span[^>]*>)+Mobile App</);
});

test("renders a union of const members and string as an input suggesting their titles", async () => {
  const schema: JsonSchema = {
    type: "object",
    properties: {
      project: {
        type: "string",
        anyOf: [
          { const: "prj_1", title: "Docs Site" },
          { const: "prj_2", title: "Mobile App" },
          { type: "string" },
        ],
      },
    },
  };

  const html = await renderFields(schema, { body: { project: "prj_typed" } });
  expect(html).not.toContain('aria-label="Type"');
  const input = html.match(/<input[^>]*id="_body\._project"[^>]*>/)?.[0];
  expect(input).toContain('role="combobox"');
  expect(input).toContain('value="prj_typed"');
});

test("the row that shows a hidden property has a bottom border only when a row for a new property follows", async () => {
  /** The classes of the trigger that shows a hidden property. */
  const triggerClass = (html: string) =>
    html.match(/<button[^>]*class="([^"]*)"[^>]*>(?:(?!<\/button>)[^])*Show Property/)?.[1];
  const schema = (dynamic: boolean) =>
    ({
      type: "object",
      "x-playground-lazy": true,
      properties: { name: { type: "string" } },
      ...(dynamic && { additionalProperties: { type: "string" } }),
    }) as JsonSchema;

  const fixed = triggerClass(await renderFields(schema(false), { body: {} }));
  expect(fixed).toContain("cursor-pointer");
  expect(fixed).not.toContain("border-b");
  expect(triggerClass(await renderFields(schema(true), { body: {} }))).toContain("border-b");
});
