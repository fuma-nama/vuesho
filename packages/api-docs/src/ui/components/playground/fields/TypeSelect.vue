<script setup lang="ts">
import { ChevronsUpDown } from "../../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { SelectIcon, SelectTrigger } from "reka-ui";
import { Select, SelectContent, SelectItem, SelectValue } from "../../select";
import { segmentClassName } from "./shared";

defineProps<{ value: string; options: { value: string; label: string }[] }>();
const emit = defineEmits<{ change: [value: string] }>();
const t = useTranslations({ note: "playground" });
const triggerClassName = cn(
  segmentClassName,
  "max-w-40 min-w-0 cursor-pointer gap-0.5 ps-1.5 pe-1",
);
</script>

<template>
  <Select
    :items="options"
    :value="value"
    @update:value="(next) => next !== null && emit('change', next as string)"
  >
    <SelectTrigger as-child>
      <button :aria-label="t('Type')" :class="triggerClassName">
        <SelectValue class="truncate" />
        <SelectIcon class="shrink-0">
          <ChevronsUpDown class="size-3" />
        </SelectIcon>
      </button>
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="option in options"
        :key="option.value"
        :value="option.value"
        class="font-mono text-xs"
      >
        {{ option.label }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
