import { computed, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref } from "vue";
import {
  dereference,
  matches,
  matchesType,
  mergeAllOf,
  sample,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import {
  stringifyFieldKey,
  useDataEngine,
  useFieldValue,
  useNamespace,
  type FieldKey,
} from "@vuesho/stf";
import { useSchemaContext } from "./context";

export { default as SchemaProvider } from "./SchemaProvider.vue";
export { useSchemaContext, type SchemaScope } from "./context";

type UnionField = "anyOf" | "oneOf";

export interface FieldInfo {
  selectedType?: string;
  oneOf: number;

  /**
   * The field that holds the union members.
   */
  unionField?: UnionField;
}

export const anyFields = {
  type: ["string", "number", "boolean", "array", "object"],
  items: true,
  additionalProperties: true,
} satisfies JsonSchema;

/**
 * Stores the dynamic info of a field, like the selected schema of a `oneOf`.
 *
 * @param fieldName - The name of the field in the form.
 * @param schema - The **resolved** JSON Schema, to generate the initial values.
 * @param depth - The depth, which tells apart fields of one name with the same schema, like a nested `oneOf`.
 */
export function useFieldInfo(
  fieldName: FieldKey,
  schema: MaybeRefOrGetter<Exclude<JsonSchema, boolean>>,
  depth = 0,
): {
  info: Readonly<Ref<FieldInfo>>;
  schema: ComputedRef<Exclude<JsonSchema, boolean>>;
  updateInfo: (value: Partial<FieldInfo>) => void;
} {
  const engine = useDataEngine();
  const { generateDefault } = useSchemaUtils();
  const resolved = computed(() => toValue(schema));
  const fieldData = useNamespace({
    namespace: `field-info:${depth}:${stringifyFieldKey(fieldName)}`,
    initial(): FieldInfo {
      const value = engine.value.get(fieldName);
      const current = resolved.value;
      const out: FieldInfo = {
        oneOf: -1,
      };
      const union = getUnion(current);
      if (union) {
        const [members, field] = union;

        out.oneOf = members.findIndex((item) => typeof item === "object" && matches(item, value));
        if (out.oneOf === -1) out.oneOf = 0;
        out.unionField = field;
      }

      if (Array.isArray(current.type)) {
        const types = current.type;

        out.selectedType = types.find((type) => matchesType(value, type)) ?? types[0];
      }

      return out;
    },
  });
  const [info, setInfo] = useFieldValue<FieldInfo>([], {
    stf: fieldData,
  });

  return {
    info,
    schema: resolved,
    updateInfo(value) {
      const updated = {
        ...info.value,
        ...value,
      };

      if (updated.oneOf === info.value.oneOf && updated.selectedType === info.value.selectedType)
        return;

      setInfo(updated);

      const current = resolved.value;
      let valueSchema: JsonSchema = current;
      if (updated.unionField) {
        valueSchema = current[updated.unionField]![updated.oneOf]!;
      } else if (updated.selectedType) {
        // The `examples` of the other types go, so the default value is valid.
        valueSchema = {
          ...current,
          type: updated.selectedType,
          examples: undefined,
        };
      }

      engine.value.update(fieldName, generateDefault(valueSchema));
    },
  };
}

export function useSchemaUtils() {
  const { readOnly } = useSchemaContext();

  return {
    generateDefault(schema: JsonSchema): unknown {
      return sample(schema as never, {
        skipNonRequired: true,
        skipReadOnly: !readOnly.value,
        quiet: true,
      });
    },
  };
}

/**
 * Dereferences the schema and merges `allOf`.
 */
export function useResolvedSchema(
  raw: MaybeRefOrGetter<JsonSchema>,
): ComputedRef<Exclude<JsonSchema, boolean>> {
  return computed(() => {
    let out = dereference(toValue(raw));

    if (typeof out === "object" && out.allOf) {
      out = mergeAllOf(out);
    }

    return typeof out === "boolean" ? anyFields : out;
  });
}

function getUnion(
  schema: Exclude<JsonSchema, boolean>,
): [readonly JsonSchema[], UnionField] | undefined {
  if (schema.anyOf) {
    return [schema.anyOf, "anyOf"];
  }

  if (schema.oneOf) return [schema.oneOf, "oneOf"];
}
