<script setup lang="ts" generic="V extends string | number">
import type { Component } from "vue";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useTranslations } from "vuesho/ui/translate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";

/** Selects the example request loaded in a playground, in the header of its dialog. */
defineProps<{
  items: { value: V; label: string | Component }[];
  value: V | null;
  disabled?: boolean;
}>();
const emit = defineEmits<{ "update:value": [value: V] }>();
const t = useTranslations({ note: "playground" });
</script>

<template>
  <Select
    v-if="items.length > 1"
    :items="items"
    :value="value"
    :disabled="disabled"
    @update:value="(next) => next !== null && emit('update:value', next as V)"
  >
    <SelectTrigger
      class="h-8 w-auto max-w-64 gap-1.5 border-0 bg-transparent px-2 text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2"
    >
      <span class="text-fd-muted-foreground">{{ t("Example") }}</span>
      <SelectValue class="truncate font-medium" />
    </SelectTrigger>
    <SelectContent align="end">
      <SelectItem v-for="item in items" :key="item.value" :value="item.value">
        <RenderNode :node="item.label" />
      </SelectItem>
    </SelectContent>
  </Select>
</template>
