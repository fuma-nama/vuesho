<script setup lang="ts">
import { computed } from "vue";
import { SchemaUI } from "../../components/schema";
import Row from "./Row.vue";
import ValueRow from "./ValueRow.vue";

/** A row of a schema, or of the value in its place, like a number of seconds. */
const props = defineProps<{ label: string; name: string; value: unknown }>();
// A JSON Schema is an object or a boolean.
const schema = computed(
  () =>
    typeof props.value === "boolean" || (typeof props.value === "object" && props.value !== null),
);
</script>

<template>
  <ValueRow v-if="!schema" :label="label" :value="value" />
  <Row v-else :label="label">
    <template #value>
      <SchemaUI :client="{ name, as: 'body' }" :root="value as never" />
    </template>
  </Row>
</template>
