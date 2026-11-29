<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { Variable } from "../../icons";
import { isRequiredArgument } from "graphql";
import { useTranslations } from "vuesho/ui/translate";
import type { FieldKey } from "@vuesho/stf";
import { FieldRow, type FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import { JsonEditor } from "@vuesho/api-docs/ui/components/playground/json-editor";
import { Section } from "@vuesho/api-docs/ui/components/playground/panels";
import { Segmented, SegmentedList } from "@vuesho/api-docs/ui/components/segmented";
import { useOperation } from "@vuesho/graphql/client";
import { inputTypeToJsonSchema } from "@vuesho/graphql/playground";

const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "graphql playground" });
const operation = useOperation();
const variablesField: FieldKey = ["variables"];
const mode = shallowRef("form");
const entries = computed(() =>
  operation.value.field.args.map((arg): FieldEntry => ({
    fieldName: ["variables", arg.name],
    name: arg.name,
    schema: inputTypeToJsonSchema(arg.type),
    removal: isRequiredArgument(arg) ? undefined : "unset",
  })),
);
const editors = computed(() => [
  { value: "form", label: t("Form") },
  { value: "json", label: "JSON" },
]);
</script>

<template>
  <Section :icon="Variable" :title="t('Variables')">
    <template v-if="entries.length > 0" #actions>
      <Segmented v-model="mode">
        <SegmentedList :aria-label="t('Editor')" :items="editors" />
      </Segmented>
    </template>
    <p v-if="entries.length === 0" class="px-4 py-3 text-xs text-fd-muted-foreground">
      {{ t("This operation has no arguments.") }}
    </p>
    <JsonEditor v-else-if="mode === 'json'" :field-name="variablesField" />
    <template v-else>
      <FieldRow
        v-for="(entry, i) in entries"
        :key="entry.name"
        :entry="entry"
        :required="!entry.removal"
        :description="operation.field.args[i]!.description ?? undefined"
        :type="String(operation.field.args[i]!.type)"
        @navigate="emit('navigate', entry, entries)"
      />
    </template>
  </Section>
</template>
