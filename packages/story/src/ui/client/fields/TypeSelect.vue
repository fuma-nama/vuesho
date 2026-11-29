<script setup lang="ts">
import { computed } from "vue";
import { ChevronsUpDown } from "../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { SelectIcon, SelectTrigger } from "reka-ui";
import type { TypeNode } from "@vuesho/story/type-tree";
import { Select, SelectContent, SelectItem, SelectValue } from "../components/select";
import { memberLabel } from "./shared";

const props = defineProps<{ value: number; options: TypeNode[] }>();
const emit = defineEmits<{ change: [index: number] }>();
const t = useTranslations({ note: "story arguments form" });
const items = computed(() =>
  props.options.map((node, i) => ({ value: i, label: memberLabel(node) })),
);
</script>

<template>
  <Select
    :items="items"
    :value="value"
    @update:value="(v) => v !== null && emit('change', v as number)"
  >
    <SelectTrigger as-child>
      <button
        :aria-label="t('Type')"
        class="flex h-5 max-w-40 min-w-0 cursor-pointer items-center gap-0.5 rounded-md border bg-fd-secondary ps-1.5 pe-1 font-mono text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring/50 data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground"
      >
        <SelectValue class="truncate" />
        <SelectIcon class="shrink-0">
          <ChevronsUpDown class="size-3" />
        </SelectIcon>
      </button>
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        class="font-mono text-xs"
      >
        {{ item.label }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
