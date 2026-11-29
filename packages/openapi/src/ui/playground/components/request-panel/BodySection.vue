<script setup lang="ts">
import { computed, shallowRef, type PropType } from "vue";
import { Braces } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { useResolvedSchema } from "@vuesho/api-docs/ui/components/playground/schema";
import { FieldRows, type FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import { Section } from "@vuesho/api-docs/ui/components/playground/panels";
import { JsonEditor } from "@vuesho/api-docs/ui/components/playground/json-editor";
import { Segmented, SegmentedList } from "@vuesho/api-docs/ui/components/segmented";
import type { PlaygroundClientOptions, RequestBodyInfo } from "@vuesho/openapi/playground";

const props = defineProps({
  body: { type: Object as PropType<RequestBodyInfo>, required: true },
  renderBodyField: {
    type: Function as PropType<PlaygroundClientOptions["renderBodyField"]>,
    default: undefined,
  },
});
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "playground" });
const mode = shallowRef("form");
const root = useResolvedSchema(() => props.body.schema);
const entry = computed<FieldEntry>(() => ({
  fieldName: ["body"],
  name: "body",
  schema: props.body.schema,
}));
const allowJson = computed(
  () =>
    !props.renderBodyField &&
    props.body.mediaType !== "multipart/form-data" &&
    !(root.value.type === "string" && root.value.format === "binary"),
);
const modes = computed(() => [
  { value: "form", label: t("Form") },
  { value: "json", label: "JSON" },
]);
const CustomBody = () => props.renderBodyField?.("body", props.body);
</script>

<template>
  <Section :icon="Braces" :title="t('Body')">
    <template #actions>
      <code class="min-w-0 truncate text-xs text-fd-muted-foreground">{{ body.mediaType }}</code>
      <Segmented
        v-if="allowJson"
        :model-value="mode"
        @update:model-value="(value) => (mode = String(value))"
      >
        <SegmentedList :aria-label="t('Editor')" :items="modes" />
      </Segmented>
    </template>
    <CustomBody v-if="renderBodyField" />
    <JsonEditor v-else-if="allowJson && mode === 'json'" :field-name="entry.fieldName" />
    <FieldRows
      v-else
      :entry="entry"
      @navigate="(child, siblings) => emit('navigate', child, siblings)"
    />
  </Section>
</template>
