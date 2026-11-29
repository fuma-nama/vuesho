<script setup lang="ts">
import { computed } from "vue";
import { Plus } from "../../icons";
import { useArray, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { getDefaultValue, type ArrayNode } from "@vuesho/story/type-tree";
import FieldRow from "./FieldRow.vue";
import { rowButtonClassName } from "./shared";
import type { FieldEntry } from "./types";

const props = defineProps<{ fieldName: FieldKey; node: ArrayNode }>();
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "story arguments form" });
const { items, insertItem, removeItem } = useArray(() => props.fieldName);
const entries = computed(() =>
  items.value.map((item): FieldEntry => ({
    fieldName: item.field,
    name: `[${item.index}]`,
    node: props.node.elementType,
    removal: "remove",
  })),
);
</script>

<template>
  <FieldRow
    v-for="(entry, i) in entries"
    :key="i"
    :entry="entry"
    @navigate="emit('navigate', entry, entries)"
    @remove="removeItem(i)"
  />
  <button
    type="button"
    :class="rowButtonClassName"
    @click="insertItem(getDefaultValue(node.elementType))"
  >
    <Plus class="size-3.5" />
    {{ t("Add Item") }}
  </button>
</template>
