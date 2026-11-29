// Copied from `packages/openapi/src/utils/schema.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.

import type { ExampleObject, HttpMethods, MediaTypeObject, TagObject } from "../types";
import { idToTitle } from "@vuesho/api-docs";
import { dereference, getRaw } from "@vuesho/api-docs/json-schema";

/** The operation fields of a Path Item, in the order of the pages. */
export const methodKeys = [
  "get",
  "query",
  "post",
  "patch",
  "delete",
  "head",
  "put",
  "options",
  "trace",
] as const satisfies readonly HttpMethods[];

export function getPreferredType(body: Record<string, unknown>): string | undefined {
  if ("application/json" in body) return "application/json";

  return Object.keys(body)[0];
}

export function getTagDisplayName(tag: TagObject): string {
  if ("x-displayName" in tag && typeof tag["x-displayName"] === "string")
    return tag["x-displayName"];

  if (tag.summary) return tag.summary;
  return idToTitle(tag.name!);
}

interface ExampleLike {
  example?: unknown;
  examples?: {
    [media: string]: ExampleObject;
  };
  content?: {
    [media: string]: MediaTypeObject;
  };
}

export function pickExample(value: ExampleLike): unknown | undefined {
  // Example values must be plain objects, so `getRaw` unwraps the magic proxies.
  if (value.example !== undefined) {
    return getRaw(value.example);
  }

  if (value.content) {
    const type = getPreferredType(value.content);
    const content = type ? dereference(value.content[type]) : undefined;

    if (type && content) {
      const example = value.examples?.[type];
      const out =
        (example !== undefined ? getExampleValue(dereference(example)) : undefined) ??
        pickExample(content);
      if (out !== undefined) return out;
    }
  }

  if (value.examples) {
    const examples = Object.values(value.examples);
    if (examples.length > 0) return getExampleValue(dereference(examples[0]));
  }
}

/** OpenAPI 3.2 adds `dataValue`, which wins over `value`. */
export function getExampleValue(example: ExampleObject): unknown {
  return getRaw(example.dataValue ?? example.value);
}
