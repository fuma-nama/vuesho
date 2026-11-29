import { expectTypeOf, test } from "vitest";
import { h, type Ref } from "vue";
import {
  generateSchemaUI,
  SchemaUIProvider,
  useSchemaUI,
  type JsonSchema,
  type SchemaData,
  type SchemaPathItem,
} from "@vuesho/api-docs/json-schema";
import { bundle } from "@vuesho/api-docs/json-schema/bundle";
import { createPageComponents, type PageComponents } from "@vuesho/api-docs/ui/components/defaults";
import { ExampleSelect, useCodeUsageId } from "@vuesho/api-docs/ui/components/example";
import { SchemaUI } from "@vuesho/api-docs/ui/components/schema";
import { useServerStore } from "@vuesho/api-docs/ui/utils/use-server-store";

// The types come from the declarations of the build, and those of the UI from its sources, which ship as written, as a
// site reads them. A type error fails `types:check`. The composables aren't called, since they run in the setup of a
// component.

test("the schemas are typed, without installing the packages that type them", () => {
  expectTypeOf<JsonSchema>().not.toBeAny();
  expectTypeOf(bundle<{ openapi: string }>).returns.resolves.toEqualTypeOf<{ openapi: string }>();
  const generated = generateSchemaUI({
    root: { type: "string" },
    renderMarkdown: (md) => h("p", md),
    renderCodeblock: ({ code }) => code,
  });
  expectTypeOf(generated.refs).toEqualTypeOf<Record<string, SchemaData>>();

  h(SchemaUIProvider, { id: "body", name: "Body", generated });
  // @ts-expect-error: the generated schemas are required
  h(SchemaUIProvider, { id: "body", name: "Body" });
  expectTypeOf(useSchemaUI)
    .returns.toHaveProperty("path")
    .toEqualTypeOf<Readonly<Ref<SchemaPathItem[]>>>();
});

test("the components of the UI type their props, and the composables return refs", () => {
  const generated = generateSchemaUI({
    root: { type: "string" },
    renderMarkdown: (md) => h(createPageComponents({}).Markdown, { md }),
    renderCodeblock: ({ lang, code }) => h(createPageComponents({}).CodeBlock, { lang, code }),
  });
  h(SchemaUI, { rootId: "body", name: "body", as: "body", generated });
  // @ts-expect-error: the generated schemas are required
  h(SchemaUI, { rootId: "body", name: "body" });
  // @ts-expect-error: a body or a property
  h(SchemaUI, { rootId: "body", name: "body", as: "table", generated });

  const page = createPageComponents({ components: { Heading: createPageComponents({}).Heading } });
  expectTypeOf(page).toEqualTypeOf<PageComponents>();

  h(ExampleSelect, { items: [{ value: "json", label: "JSON" }], value: "json" });
  // @ts-expect-error: the value of the selected item is required
  h(ExampleSelect, { items: [{ value: "json", label: "JSON" }] });

  expectTypeOf(useServerStore<{ url: string; variables: Record<string, string> }>)
    .returns.toHaveProperty("server")
    .toEqualTypeOf<Readonly<Ref<{ url: string; variables: Record<string, string> } | null>>>();
  expectTypeOf(useCodeUsageId).returns.toEqualTypeOf<Readonly<Ref<string | null>>>();
});
