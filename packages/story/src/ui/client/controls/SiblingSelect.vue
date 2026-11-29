<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import type { FieldEntry } from "../fields";
import type { Motion } from "./classes";

/** The current field, which switches to the other nested fields of its parent. */
const props = defineProps<{ entry: FieldEntry; siblings: FieldEntry[] }>();
const emit = defineEmits<{ select: [sibling: FieldEntry, motion: Motion] }>();
const t = useTranslations({ note: "story controls" });

// Names are unique among siblings.
function onValueChange(name: unknown) {
  const next = props.siblings.findIndex((item) => item.name === name);
  if (next === -1) return;
  const current = props.siblings.findIndex((item) => item.name === props.entry.name);
  emit("select", props.siblings[next]!, next > current ? "next" : "previous");
}
</script>

<template>
  <Select :value="entry.name" @update:value="onValueChange">
    <SelectTrigger
      :aria-label="t('Switch Field')"
      class="h-7 w-auto min-w-0 gap-1 border-0 bg-transparent px-1.5 py-0 font-mono text-[0.8125rem] font-medium text-fd-foreground hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 data-[state=open]:bg-fd-accent"
    >
      <SelectValue class="truncate" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in siblings"
        :key="item.name"
        :value="item.name"
        class="font-mono text-[0.8125rem]"
      >
        {{ item.name }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
