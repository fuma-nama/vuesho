<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { ValueRow } from "@vuesho/api-docs/ui/components/playground/fields";
import { useAuthField } from "./context";

/**
 * A row that edits the value of the auth field, or its property at `path`. `start`, fixed text before the input, is
 * also a slot, and the slot `end` goes after the input.
 */
const props = defineProps({
  name: { type: String, required: true },
  type: { type: String, default: undefined },
  description: { type: String, default: undefined },
  /** A secret string by default, entered in a password input. */
  schema: {
    type: Object as PropType<Exclude<JsonSchema, boolean>>,
    default: (): Exclude<JsonSchema, boolean> => ({ type: "string", format: "password" }),
  },
  path: { type: String, default: undefined },
  start: { type: String, default: undefined },
});
defineSlots<{ start?: () => unknown; end?: () => unknown }>();
const { field } = useAuthField();
const fieldName = computed(() =>
  props.path ? [...field.value.fieldName, props.path] : field.value.fieldName,
);
</script>

<template>
  <ValueRow
    :name="name"
    :type="type"
    :description="description"
    :start="start"
    :field-name="fieldName"
    :field="schema"
  >
    <template v-if="$slots.start" #start><slot name="start" /></template>
    <template v-if="$slots.end" #end><slot name="end" /></template>
  </ValueRow>
</template>
