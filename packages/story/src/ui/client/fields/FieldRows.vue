<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import ArrayRows from "./ArrayRows.vue";
import { useFieldType } from "./field-type";
import ObjectRows from "./ObjectRows.vue";
import TypeSelect from "./TypeSelect.vue";
import type { FieldEntry } from "./types";
import ValueRow from "./ValueRow.vue";

/** The rows of a field: properties for an object, items for an array, and an input otherwise. */
const props = defineProps<{ entry: FieldEntry }>();
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "story arguments form" });
const { node, selector } = useFieldType(
  () => props.entry.fieldName,
  () => props.entry.node,
);
</script>

<template>
  <div
    v-if="selector"
    class="flex min-h-10 items-center gap-2 border-b ps-4 pe-4 text-xs text-fd-muted-foreground @sm:pe-8"
  >
    {{ t("Type") }}
    <span class="ms-auto">
      <TypeSelect :value="selector.value" :options="selector.options" @change="selector.onChange" />
    </span>
  </div>
  <ObjectRows
    v-if="node.type === 'object'"
    :field-name="entry.fieldName"
    :node="node"
    @navigate="(child, siblings) => emit('navigate', child, siblings)"
  />
  <ArrayRows
    v-else-if="node.type === 'array'"
    :field-name="entry.fieldName"
    :node="node"
    @navigate="(child, siblings) => emit('navigate', child, siblings)"
  />
  <ValueRow
    v-else-if="node.type !== 'never'"
    :name="entry.name"
    :field-name="entry.fieldName"
    :node="node"
  />
</template>
