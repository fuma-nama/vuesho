import type { Component } from "vue";
import type { ColorModePreference } from "../site/color-mode";
import { VueshoError } from "../site/error";
import type { AnyPlugin } from "../site/plugin";
import type { MetaData } from "../site/types";

/**
 * A validator of Standard Schema (https://standardschema.dev), like Zod or Valibot, with the JSON Schemas of Standard
 * JSON Schema. The spec asks libraries to copy its types rather than depend on a package.
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaV1.Props<Input, Output>;
}

export declare namespace StandardSchemaV1 {
  export interface Props<Input = unknown, Output = Input> {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => Result<Output> | Promise<Result<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
    /** The JSON Schemas of the input and the output, which the build writes for editors. */
    readonly jsonSchema?:
      | {
          readonly input: (options: JSONSchemaOptions) => Record<string, unknown>;
          readonly output: (options: JSONSchemaOptions) => Record<string, unknown>;
        }
      | undefined;
  }
  export type Result<Output> =
    | { readonly value: Output; readonly issues?: undefined }
    | { readonly issues: readonly Issue[] };
  export interface Issue {
    readonly message: string;
    readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
  }
  export type InferOutput<Schema extends StandardSchemaV1> = NonNullable<
    Schema["~standard"]["types"]
  >["output"];
}

interface JSONSchemaOptions {
  readonly target: "draft-2020-12" | "draft-07" | "openapi-3.0" | ({} & string);
  readonly libraryOptions?: Record<string, unknown> | undefined;
}

/** The schema of the files of a collection, or a function of a file that gives it. */
export type CollectionSchema<Schema extends StandardSchemaV1> =
  | Schema
  | ((file: {
      /** The absolute path of the file. */
      path: string;
      /** The content of the file. */
      source: string;
    }) => Schema);

/** The frontmatter of a page without a schema of its collection: the fields that Vuesho reads. */
export interface DefaultPageData {
  /** The values of the params of a file with `[param]` in its path, one page each. */
  staticParams?: Record<string, string>[];
  title: string;
  /** A summary of the page, which is its meta description. */
  description?: string;
  /** A name, or a component that frontmatter in code imports. */
  icon?: string | Component;
  /** The page takes the full width of the layout, without the column of the table of contents. */
  full?: boolean;
  /** The page shows in development only, and a build leaves it out. */
  draft?: boolean;
  /** When the page was written, which gives `getPageCreatedAt()` of the page, for feeds and blogs. */
  date?: Date;
  /** The layout of the theme that renders the page, in place of its source's. */
  layout?: string;
  /** The image where the page is shared, at `url`, or the texts that a plugin drawing the image shows. */
  ogImage?:
    | { url: string; width?: number; height?: number; alt?: string }
    | { title?: string; description?: string };
  /** Keeps the page out of search engines and of every list of pages, like the sitemap and the search. */
  noindex?: boolean;
  /** The page's color mode, which the reader can't change on it. */
  colorMode?: ColorModePreference;
}

interface Field {
  check: (value: unknown) => boolean;
  expected: string;
  json: object;
  parse?: (value: any) => unknown;
  optional?: true;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const createField = (
  check: Field["check"],
  expected: string,
  json: object,
  more: Partial<Field> = {},
): Field => ({
  check,
  expected,
  json,
  optional: true,
  ...more,
});

function getTypeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

const string = createField((value) => typeof value === "string", "a string", { type: "string" });
const boolean = createField((value) => typeof value === "boolean", "a boolean", {
  type: "boolean",
});
const strings = createField(
  (value) => Array.isArray(value) && value.every((each) => typeof each === "string"),
  "a list of strings",
  { type: "array", items: { type: "string" } },
);
const staticParams = createField(
  (value) =>
    Array.isArray(value) &&
    value.every(
      (item) => isObject(item) && Object.values(item).every((each) => typeof each === "string"),
    ),
  "a list of objects of strings",
  {
    type: "array",
    items: {
      type: "object",
      propertyNames: { type: "string" },
      additionalProperties: { type: "string" },
    },
  },
);
// A component comes from data in code, like an icon of a library, while a file can only name one.
const icon = createField(
  (value) => typeof value === "string" || typeof value === "function" || isObject(value),
  "a string or a component",
  { type: "string" },
);
/** An image at `url`, with its size and `alt`, or the texts of an image that the build generates. */
function isOgImage(value: unknown): boolean {
  if (!isObject(value)) return false;

  if (typeof value.url === "string") {
    const isSize = (each: unknown) =>
      each === undefined || (typeof each === "number" && Number.isFinite(each));
    return (
      isSize(value.width) &&
      isSize(value.height) &&
      (value.alt === undefined || typeof value.alt === "string")
    );
  }

  for (const [key, item] of Object.entries(value)) {
    if ((key !== "title" && key !== "description") || typeof item !== "string") return false;
  }

  return true;
}

const ogImage = createField(
  isOgImage,
  "an object of `url`, with the numbers `width` and `height` and the string `alt`, or of the strings `title` and `description`",
  {
    anyOf: [
      {
        type: "object",
        properties: {
          url: { type: "string" },
          width: { type: "number" },
          height: { type: "number" },
          alt: { type: "string" },
        },
        required: ["url"],
      },
      {
        type: "object",
        properties: { title: { type: "string" }, description: { type: "string" } },
        additionalProperties: false,
      },
    ],
  },
  {
    // Only the known fields of an image at `url` are kept, as by Zod's `z.object()`.
    parse: (image: Record<string, unknown>) => {
      if (image.url === undefined) return image;

      const known: Record<string, unknown> = {};
      for (const key of ["url", "width", "height", "alt"]) {
        if (image[key] !== undefined) known[key] = image[key];
      }

      return known;
    },
  },
);
// YAML gives a date as text, and data in code may give a `Date`.
const date = createField(
  (value) =>
    (typeof value === "string" || value instanceof Date) &&
    !Number.isNaN(new Date(value as string).getTime()),
  "a date, like 2026-01-31",
  { type: "string" },
  { parse: (value) => new Date(value) },
);

const colorModes: readonly ColorModePreference[] = ["light", "dark", "system"];
const colorMode = createField(
  (value) => colorModes.includes(value as ColorModePreference),
  '"light", "dark" or "system"',
  { type: "string", enum: colorModes },
);

const pageFields: Record<keyof DefaultPageData, Field> = {
  staticParams,
  title: { ...string, optional: undefined },
  description: string,
  icon,
  full: boolean,
  draft: boolean,
  date,
  layout: string,
  ogImage,
  noindex: boolean,
  colorMode,
};

const metaFields: Record<keyof MetaData, Field> = {
  staticParams,
  title: string,
  pages: strings,
  pagesIndex: string,
  description: string,
  root: createField(
    (value) => typeof value === "string" || typeof value === "boolean",
    "a string or a boolean",
    { type: ["boolean", "string"] },
  ),
  defaultOpen: boolean,
  collapsible: boolean,
  icon,
};

/**
 * A schema of the listed fields that validates like Zod's `z.object()` of `vuesho/schema`, so a site without a schema
 * of its own installs no Zod. Its JSON Schemas are those Zod writes, with an icon and a date as text.
 */
function createObjectSchema<Output>(
  fields: Record<keyof Output, Field>,
): StandardSchemaV1<unknown, Output> {
  const toJsonSchema = ({ target }: JSONSchemaOptions, output: boolean) => {
    const dialect = {
      "draft-07": "http://json-schema.org/draft-07/schema#",
      "draft-2020-12": "https://json-schema.org/draft/2020-12/schema",
    }[target as string];
    if (!dialect) throw new Error(`the JSON Schema target "${target}" is not supported`);

    const entries = Object.entries<Field>(fields);
    // In the output, a field that parses to another value can be anything.
    const properties = Object.fromEntries(
      entries.map(([key, each]) => [key, output && each.parse ? {} : each.json]),
    );

    const required = entries.flatMap(([key, each]) => (each.optional ? [] : [key]));
    return {
      $schema: dialect,
      type: "object",
      properties,
      ...(required.length > 0 && { required }),
    };
  };

  return {
    "~standard": {
      version: 1,
      vendor: "vuesho",
      validate(value) {
        if (!isObject(value)) return { issues: [{ message: "expected an object" }] };

        const issues: StandardSchemaV1.Issue[] = [];
        const output: Record<string, unknown> = {};

        for (const [key, each] of Object.entries<Field>(fields)) {
          const item = value[key];
          if (item === undefined && each.optional) continue;

          if (!each.check(item)) {
            const message = `expected ${each.expected}, received ${getTypeName(item)}`;
            issues.push({ message, path: [key] });
            continue;
          }

          output[key] = each.parse ? each.parse(item) : item;
        }

        return issues.length > 0 ? { issues } : { value: output as Output };
      },
      jsonSchema: {
        input: (options) => toJsonSchema(options, false),
        output: (options) => toJsonSchema(options, true),
      },
    },
  };
}

/** The schema of a page's frontmatter that collections use by default, without Zod. */
export const defaultPageSchema = createObjectSchema<DefaultPageData>(pageFields);

/** The schema of a meta file that collections use by default, without Zod: the fields of Fumadocs' `metaSchema`. */
export const defaultMetaSchema = createObjectSchema<MetaData>(metaFields);

export const formatIssues = (issues: readonly StandardSchemaV1.Issue[]) =>
  issues
    .map(({ path, message }) => {
      const keys = path?.map((key) => String(typeof key === "object" ? key.key : key));
      const field = keys?.length ? `${keys.join(".")}: ` : "";
      return `\n  - ${field}${message}`;
    })
    .join("");

export type FrontmatterFields = ReadonlyMap<string, { plugin: string; schema: StandardSchemaV1 }>;

/** The frontmatter fields of the plugins, where a later plugin's field wins. */
export function collectFrontmatterFields(plugins: readonly AnyPlugin[]): FrontmatterFields {
  const fields = new Map<string, { plugin: string; schema: StandardSchemaV1 }>();

  for (const plugin of plugins) {
    for (const [key, schema] of Object.entries(plugin.frontmatter ?? {})) {
      fields.set(key, { plugin: plugin.name, schema });
    }
  }

  return fields;
}

const declaredBy = new WeakMap<StandardSchemaV1, ReadonlySet<string>>();

/**
 * The page data whose fields of the plugins were validated, which the content of the site takes as they are, like the
 * data of a collection, which its build checked.
 */
export const validated = new WeakSet<object>();

async function validateFields(
  fields: FrontmatterFields,
  values: Record<string, unknown>,
  data: object,
  schema?: { schema: StandardSchemaV1; name: string },
): Promise<{ value: Record<string, unknown> } | { issues: StandardSchemaV1.Issue[] }> {
  const value: Record<string, unknown> = { ...data };
  const issues: StandardSchemaV1.Issue[] = [];

  for (const [key, declared] of fields) {
    if (values[key] === undefined) continue;

    // The fields a schema declares are the top-level `properties` of its JSON Schema. A schema without one, like a
    // union or a schema that fails to convert, declares none, so a plugin's field overrides the schema's output.
    let schemaKeys = schema && declaredBy.get(schema.schema);
    if (schema && !schemaKeys) {
      let properties: unknown;
      try {
        properties = schema.schema["~standard"].jsonSchema?.input({
          target: "draft-07",
          libraryOptions: { unrepresentable: "any" },
        }).properties;
      } catch {}

      schemaKeys = new Set(isObject(properties) ? Object.keys(properties) : []);
      declaredBy.set(schema.schema, schemaKeys);
    }

    // The site's schema wins over a plugin's field.
    if (schema && schemaKeys!.has(key)) continue;

    const result = await declared.schema["~standard"].validate(values[key]);
    if (!result.issues) {
      value[key] = result.value;
      continue;
    }

    for (const issue of result.issues) {
      issues.push({ ...issue, path: [key, ...(issue.path ?? [])] });
    }
  }

  if (issues.length > 0) return { issues };

  validated.add(value);
  return { value };
}

export async function validateFrontmatter(
  fields: FrontmatterFields,
  frontmatter: Record<string, unknown>,
  schema: StandardSchemaV1,
  name: string,
): Promise<{ value: unknown } | { issues: readonly StandardSchemaV1.Issue[]; of: string }> {
  const own = await schema["~standard"].validate(frontmatter);
  if (own.issues) return { issues: own.issues, of: name };
  if (fields.size === 0 || !isObject(own.value)) return { value: own.value };

  const joined = await validateFields(fields, frontmatter, own.value, { schema, name });
  if ("value" in joined) return joined;

  return { issues: joined.issues, of: "the frontmatter fields of the plugins" };
}

/** Whether the data gives one of the fields. */
function hasAnyField(fields: FrontmatterFields, data: Record<string, unknown>): boolean {
  for (const key of fields.keys()) if (data[key] !== undefined) return true;
  return false;
}

export async function validatePageFields(
  fields: FrontmatterFields,
  data: Record<string, unknown>,
  file: string,
): Promise<Record<string, unknown>> {
  if (validated.has(data) || !hasAnyField(fields, data)) return data;

  const result = await validateFields(fields, data, data);
  if ("value" in result) return result.value;

  throw new VueshoError(
    `${file} doesn't match the frontmatter fields of the plugins:${formatIssues(result.issues)}`,
  );
}
