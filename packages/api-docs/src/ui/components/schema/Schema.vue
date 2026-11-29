<script setup lang="ts">
import { computed, type PropType, type VNodeChild } from "vue";
import { generateSchemaUI, type JsonSchema } from "@vuesho/api-docs/json-schema";
import { useTranslations } from "vuesho/ui/translate";
import { SchemaUI, type SchemaUIProps } from "./client";

/**
 * The Schema UI of `root`, generated with the translations of the UI. `selector` and `actions` are slots of `SchemaUI`.
 */
const props = defineProps({
  root: { type: [Object, Boolean] as PropType<JsonSchema>, required: true },
  renderMarkdown: { type: Function as PropType<(md: string) => VNodeChild>, required: true },
  renderCodeblock: {
    type: Function as PropType<(opts: { lang: string; code: string }) => VNodeChild>,
    required: true,
  },
  readOnly: { type: Boolean, default: false },
  writeOnly: { type: Boolean, default: false },
  showExample: { type: Boolean, default: false },
  client: { type: Object as PropType<Omit<SchemaUIProps, "generated">>, required: true },
});
defineSlots<{ selector?: () => unknown; actions?: () => unknown }>();
const t = useTranslations();
const generated = computed(() =>
  generateSchemaUI({
    root: props.root,
    readOnly: props.readOnly,
    writeOnly: props.writeOnly,
    showExample: props.showExample,
    renderMarkdown: props.renderMarkdown,
    renderCodeblock: props.renderCodeblock,
    translations: t.translations,
  }),
);
</script>

<template>
  <SchemaUI v-bind="client" :generated="generated">
    <template v-if="$slots.selector" #selector><slot name="selector" /></template>
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </SchemaUI>
</template>
