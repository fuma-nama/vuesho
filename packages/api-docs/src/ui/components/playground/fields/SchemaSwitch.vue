<script setup lang="ts">
import { computed, type PropType } from "vue";
import { stringify, type JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldKey } from "@vuesho/stf";
import { useFieldInfo, useResolvedSchema } from "../schema";
import { getMember, getSuggestions, isConstUnion, type Schema, type TypeSelector } from "./shared";

/**
 * Resolves the unions and multiple types of a schema to the selected one, with the selectors to change it, which the
 * default slot receives as values, the outer one first.
 */
const props = defineProps({
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  schema: { type: [Object, Boolean] as PropType<JsonSchema>, required: true },
  depth: { type: Number, default: 0 },
});
defineSlots<{ default: (props: { field: Schema; selectors: TypeSelector[] }) => unknown }>();
const field = useResolvedSchema(() => props.schema);
const { info, updateInfo } = useFieldInfo(props.fieldName, field, props.depth);
const member = computed(() => getMember(field.value, info.value));
// A union of `const` members is one select, not a switch between them.
const resolved = computed(() => {
  const union = info.value.unionField ? field.value[info.value.unionField] : undefined;
  return (
    member.value === undefined || isConstUnion(union) || getSuggestions(field.value) !== undefined
  );
});
const selector = computed((): TypeSelector | undefined => {
  const union = info.value.unionField ? field.value[info.value.unionField] : undefined;
  const types = Array.isArray(field.value.type) ? field.value.type : undefined;
  if (union && union.length > 1) {
    return {
      value: String(info.value.oneOf),
      options: union.map((item, i) => ({
        value: String(i),
        label: stringify(item, { alias: true }),
      })),
      onChange: (v) => updateInfo({ oneOf: Number(v) }),
    };
  }
  if (types && types.length > 1) {
    return {
      value: info.value.selectedType ?? types[0]!,
      options: types.map((type) => ({ value: type, label: type })),
      onChange: (v) => updateInfo({ selectedType: v }),
    };
  }
});
</script>

<template>
  <slot v-if="resolved" :field="field" :selectors="[]" />
  <SchemaSwitch v-else :field-name="fieldName" :schema="member!" :depth="depth + 1">
    <template #default="inner">
      <slot
        :field="inner.field"
        :selectors="selector ? [selector, ...inner.selectors] : inner.selectors"
      />
    </template>
  </SchemaSwitch>
</template>
