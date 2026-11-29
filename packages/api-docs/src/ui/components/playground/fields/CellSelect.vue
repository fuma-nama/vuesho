<script setup lang="ts">
import { ChevronDown } from "../../../icons";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { SelectIcon, SelectTrigger } from "reka-ui";
import { Select, SelectContent, SelectItem, SelectValue } from "../../select";
import type { CellSelectItem } from "./shared";

defineProps<{
  id?: string;
  items: CellSelectItem[];
  value: string | null;
  placeholder?: string;
}>();
const emit = defineEmits<{ "update:value": [value: string] }>();
// The whole cell opens it, and the arrow ends the cell, so the arrows line up across rows.
</script>

<template>
  <Select
    :items="items"
    :value="value"
    @update:value="(next) => next !== null && emit('update:value', next as string)"
  >
    <SelectTrigger as-child>
      <button
        :id="id"
        class="flex min-w-0 flex-1 cursor-pointer items-center px-3 text-start text-fd-foreground outline-hidden data-placeholder:text-fd-muted-foreground"
      >
        <span class="flex min-w-0 flex-1 items-center justify-between gap-2 font-mono text-xs">
          <SelectValue class="truncate" :placeholder="placeholder" />
          <SelectIcon class="shrink-0 text-fd-muted-foreground">
            <ChevronDown class="size-3.5" />
          </SelectIcon>
        </span>
      </button>
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        class="text-[0.8125rem]"
      >
        <RenderNode :node="item.label" />
        <template v-if="item.description" #description>
          <span class="text-xs text-fd-muted-foreground"
            ><RenderNode :node="item.description"
          /></span>
        </template>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
