import { generateSchemaUI } from "@vuesho/api-docs/json-schema";
import { expect, test } from "vitest";
import { isReactive, ref } from "vue";

// The tests of `@fumadocs/json-schema` cover the schemas that `generateSchemaUI()` gives, and these cover what Vuesho
// adds to it.

test("the refs are read through a ref of Vue, which never makes them reactive", () => {
  const generated = ref(
    generateSchemaUI({
      root: { type: "object", properties: { name: { type: "string" } } },
      renderMarkdown: (md) => md,
      renderCodeblock: () => null,
    }),
  );
  expect(isReactive(generated.value)).toBe(true);
  expect(isReactive(generated.value.refs)).toBe(false);

  const root = generated.value.refs[generated.value.$root]!;
  expect(root.type === "object" && root.props).toEqual([
    { $type: "__root#0", name: "name", required: false },
  ]);
  expect(isReactive(root)).toBe(false);
  expect(generated.value.refs["__root#0"]!.typeName).toBe("string");
});

test("the texts of the info tags are translated with the note of the schema UI", () => {
  const { $root, refs } = generateSchemaUI({
    root: { type: "string", format: "email", default: "a" },
    renderMarkdown: (md) => md,
    renderCodeblock: () => null,
    translations: { "Format(schema UI)": "Formato" },
  });
  const tags = refs[$root]!.infoTags!;
  expect(tags.map((tag) => "label" in tag && tag.label)).toEqual(["Formato", "Default"]);
});
