<script setup lang="ts">
import { computed, type PropType } from "vue";
import { stringifyFieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";
import type { FieldEntry } from "../fields";
import type { Motion } from "./classes";

/** Shows the current field, and switches to the other nested fields of its parent. */
const props = defineProps({
  entry: { type: Object as PropType<FieldEntry>, required: true },
  siblings: { type: Array as PropType<FieldEntry[]>, required: true },
});
const emit = defineEmits<{ select: [sibling: FieldEntry, motion: Motion] }>();
const t = useTranslations({ note: "playground" });
const current = computed(() => stringifyFieldKey(props.entry.fieldName));
const items = computed(() =>
  props.siblings.map((item) => ({
    value: stringifyFieldKey(item.fieldName),
    label: item.name,
  })),
);

function onValueChange(value: unknown) {
  const next = items.value.findIndex((item) => item.value === value);
  if (next === -1 || value === current.value) return;
  const prev = items.value.findIndex((item) => item.value === current.value);
  emit("select", props.siblings[next]!, next > prev ? "next" : "previous");
}
</script>

<template>
  <Select :items="items" :value="current" @update:value="onValueChange">
    <SelectTrigger
      :aria-label="t('Switch Field')"
      class="h-7 w-auto min-w-0 gap-1.5 border-0 bg-transparent px-1.5 py-0 font-mono text-[0.8125rem] font-medium text-fd-foreground hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 data-[state=open]:bg-fd-accent"
    >
      <SelectValue class="truncate" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        class="font-mono text-[0.8125rem]"
      >
        {{ item.label }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
