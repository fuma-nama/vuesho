<script setup lang="ts">
import { type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import ArrayRows from "./ArrayRows.vue";
import FieldMarkdown from "./FieldMarkdown.vue";
import ObjectRows from "./ObjectRows.vue";
import SchemaSwitch from "./SchemaSwitch.vue";
import { getType, typeLabel } from "./shared";
import TypePill from "./TypePill.vue";
import TypeSelects from "./TypeSelects.vue";
import type { FieldEntry } from "./types";
import ValueRow from "./ValueRow.vue";

/** The rows of a field: properties for an object, items for an array, and an input otherwise. */
defineProps({
  entry: { type: Object as PropType<FieldEntry>, required: true },
  showDescription: { type: Boolean, default: false },
});
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "playground" });
</script>

<template>
  <SchemaSwitch :field-name="entry.fieldName" :schema="entry.schema">
    <template #default="{ field, selectors }">
      <div
        v-if="showDescription && field.description"
        class="border-b px-4 py-2.5 text-xs text-fd-muted-foreground [&_a]:underline"
      >
        <FieldMarkdown :md="field.description" />
      </div>
      <div
        v-if="selectors.length > 0"
        class="flex min-h-10 items-center gap-2 border-b ps-4 pe-4 text-xs text-fd-muted-foreground"
      >
        {{ t("Schema") }}
        <span class="ms-auto">
          <TypePill>
            <template #type><TypeSelects :selectors="selectors" /></template>
          </TypePill>
        </span>
      </div>
      <ObjectRows
        v-if="getType(field) === 'object'"
        :field-name="entry.fieldName"
        :field="field"
        @navigate="(child, siblings) => emit('navigate', child, siblings)"
      />
      <ArrayRows
        v-else-if="getType(field) === 'array'"
        :field-name="entry.fieldName"
        :field="field"
        @navigate="(child, siblings) => emit('navigate', child, siblings)"
      />
      <ValueRow
        v-else
        :name="entry.name"
        :type="typeLabel(field)"
        required
        :field-name="entry.fieldName"
        :field="field"
      />
    </template>
  </SchemaSwitch>
</template>
