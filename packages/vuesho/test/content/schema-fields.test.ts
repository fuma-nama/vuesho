import {
  metaSchema as fumadocsMetaSchema,
  pageSchema as fumadocsPageSchema,
} from "fumadocs-core/source/schema";
import { expect, test } from "vitest";
import { defaultMetaSchema, defaultPageSchema } from "../../src/content/schema";
import { metaSchema, pageSchema } from "../../src/content/zod-schemas";

// Vuesho writes its schemas twice: with Zod, for a site that extends them, and without Zod, so that a site with no
// schema of its own doesn't install Zod. These tests keep the two in step.

const keys = (value: object) => Object.keys(value).sort();

// The fields of Fumadocs whose names start with `_` hold the data of its integrations, which the plugins of the
// integrations declare.
const fumadocsFields = (schema: { shape: object }) =>
  keys(schema.shape).filter((key) => !key.startsWith("_"));

test("the default schemas and the Zod schemas have the fields of Fumadocs and those of Vuesho", () => {
  const ownPageFields = ["colorMode", "date", "draft", "layout", "noindex", "ogImage"];
  expect(keys(pageSchema.shape)).toEqual(
    [...fumadocsFields(fumadocsPageSchema), ...ownPageFields].sort(),
  );
  const fieldsOf = (schema: typeof defaultPageSchema | typeof defaultMetaSchema) =>
    schema["~standard"].jsonSchema!.input({ target: "draft-07" }).properties as object;
  expect(keys(fieldsOf(defaultPageSchema))).toEqual(keys(pageSchema.shape));
  expect(keys(metaSchema.shape)).toEqual(fumadocsFields(fumadocsMetaSchema));
  expect(keys(fieldsOf(defaultMetaSchema))).toEqual(keys(metaSchema.shape));
});

test("the JSON Schemas of the default schemas are those of the Zod schemas, with an icon and a date as text", () => {
  const options = { target: "draft-07", libraryOptions: { unrepresentable: "any" } };
  const zod = (schema: typeof pageSchema | typeof metaSchema) =>
    schema["~standard"].jsonSchema.input(options) as { properties: object };
  const page = zod(pageSchema);
  expect(defaultPageSchema["~standard"].jsonSchema?.input(options)).toEqual({
    ...page,
    // A file can only name an icon, since a component icon comes only from frontmatter in code, and a date in a file
    // is text.
    properties: { ...page.properties, icon: { type: "string" }, date: { type: "string" } },
  });
  const meta = zod(metaSchema);
  expect(defaultMetaSchema["~standard"].jsonSchema?.input(options)).toEqual({
    ...meta,
    properties: { ...meta.properties, icon: { type: "string" } },
  });
});

test("both page schemas take the image of a page, `ogImage` of its page data, or its texts, with their fields only", async () => {
  const image = { url: "/banner.png", width: 1200, height: 630, alt: "Acme" };
  for (const schema of [defaultPageSchema, pageSchema]) {
    const valid = await schema["~standard"].validate({
      title: "A",
      ogImage: { ...image, extra: 1 },
    });
    expect(valid).toMatchObject({ value: { ogImage: image } });
    expect((valid as { value: { ogImage: object } }).value.ogImage).toEqual(image);
    // Without `url`, the texts of an image that a plugin draws.
    const texts = { title: "B", description: "C" };
    expect(await schema["~standard"].validate({ title: "A", ogImage: texts })).toEqual({
      value: { title: "A", ogImage: texts },
    });
    for (const ogImage of [
      { width: 1200 },
      { title: "B", width: 1200 },
      { url: "/a.png", width: "1200" },
      "/a.png",
    ]) {
      const invalid = await schema["~standard"].validate({ title: "A", ogImage });
      expect(invalid.issues?.[0]?.path?.[0], JSON.stringify(ogImage)).toBe("ogImage");
    }
  }
});

test("both page schemas take `noindex` and `colorMode`, the fields of the page data a page sets", async () => {
  for (const schema of [defaultPageSchema, pageSchema]) {
    expect(
      await schema["~standard"].validate({ title: "A", noindex: true, colorMode: "dark" }),
    ).toEqual({ value: { title: "A", noindex: true, colorMode: "dark" } });
    for (const field of [{ noindex: "yes" }, { colorMode: "dim" }]) {
      const invalid = await schema["~standard"].validate({ title: "A", ...field });
      expect(invalid.issues?.[0]?.path?.[0], JSON.stringify(field)).toBe(Object.keys(field)[0]);
    }
  }
});
