import {
  dereference,
  matches,
  matchesType,
  mergeAllOf,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import type { DataEngine } from "@vuesho/stf";
import { getType, type Schema } from "./shared";
import type { FieldEntry } from "./types";

/**
 * Resolves the unions and multiple types of a field from its value, as `useFieldInfo()` does at first.
 */
export function resolveField(schema: JsonSchema, value: unknown, depth = 0): Schema | undefined {
  let field = dereference(schema);
  if (typeof field !== "object") return;
  if (field.allOf) field = mergeAllOf(field) as Schema;

  const union = field.anyOf ?? field.oneOf;
  if (union && union.length > 0 && depth < 4) {
    const idx = union.findIndex((item) => typeof item === "object" && matches(item, value));
    return resolveField(union[idx === -1 ? 0 : idx]!, value, depth + 1);
  }

  if (Array.isArray(field.type)) {
    return {
      ...field,
      type: field.type.find((item) => matchesType(value, item)) ?? field.type[0],
    };
  }
  return field;
}

/** The candidates that open in their own panel: the siblings of a nested field. */
export function getNestedFields(engine: DataEngine, candidates: FieldEntry[]): FieldEntry[] {
  const out: FieldEntry[] = [];
  for (const item of candidates) {
    const field = resolveField(item.schema, engine.get(item.fieldName));
    const type = field && getType(field);
    if (type === "object" || type === "array") out.push(item);
  }
  return out;
}

export function getRemoval(required: boolean, removable: boolean): FieldEntry["removal"] {
  if (removable) return "remove";
  if (!required) return "unset";
}
