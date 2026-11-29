<script setup lang="ts">
import { provide, toRef, type Component, type PropType } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { SchemaKey } from "./context";

const props = defineProps({
  readOnly: { type: Boolean, required: true },
  writeOnly: { type: Boolean, required: true },
  docRoot: { type: Object as PropType<Exclude<JsonSchema, boolean>>, required: true },
  /** Renders the descriptions of fields. */
  Markdown: { type: [Object, Function] as PropType<Component<{ md: string }>>, default: undefined },
});
provide(SchemaKey, {
  readOnly: toRef(props, "readOnly"),
  writeOnly: toRef(props, "writeOnly"),
  docRoot: toRef(props, "docRoot"),
  Markdown: toRef(props, "Markdown"),
});
</script>

<template>
  <slot />
</template>
