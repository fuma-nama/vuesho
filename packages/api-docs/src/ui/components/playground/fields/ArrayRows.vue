<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Plus } from "../../../icons";
import { useArray, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { anyFields, useSchemaUtils } from "../schema";
import FieldRow from "./FieldRow.vue";
import { rowButtonClassName, type Schema } from "./shared";
import type { FieldEntry } from "./types";

const props = defineProps({
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
});
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "playground" });
const { generateDefault } = useSchemaUtils();
const { items, insertItem, removeItem } = useArray(() => props.fieldName);
const itemSchema = computed(() => props.field.items ?? anyFields);
const entries = computed(() =>
  items.value.map((item): FieldEntry => ({
    fieldName: item.field,
    name: `[${item.index}]`,
    schema: itemSchema.value,
    removal: "remove",
  })),
);
</script>

<template>
  <FieldRow
    v-for="(entry, i) in entries"
    :key="i"
    :entry="entry"
    required
    :on-remove="() => removeItem(i)"
    @navigate="emit('navigate', entry, entries)"
  />
  <button
    type="button"
    :class="rowButtonClassName"
    @click="insertItem(generateDefault(itemSchema))"
  >
    <Plus class="size-3.5" />
    {{ t("Add Item") }}
  </button>
</template>
