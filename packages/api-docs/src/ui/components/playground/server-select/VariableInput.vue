<script setup lang="ts">
import { computed, type PropType } from "vue";
import { useFieldValue } from "@vuesho/stf";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";
import type { ServerVariable } from "./types";

const props = defineProps({
  fieldName: { type: String, required: true },
  variable: { type: Object as PropType<ServerVariable>, required: true },
});
const t = useTranslations({ note: "playground server select" });
const id = computed(() => `server-${props.fieldName}`);
const [value, setValue] = useFieldValue(() => [props.fieldName], {
  compute(currentValue) {
    return typeof currentValue === "string" ? currentValue : undefined;
  },
});
const example = computed(() => props.variable.examples?.[0]);
const inputClassName = computed(() =>
  cn(
    "h-8 w-full rounded-md border bg-fd-secondary px-2 font-mono text-[0.8125rem] text-fd-secondary-foreground outline-hidden placeholder:text-fd-muted-foreground focus-visible:ring-2 focus-visible:ring-fd-ring",
    example.value === undefined && "placeholder:font-sans",
  ),
);
</script>

<template>
  <Select
    v-if="variable.enum"
    :value="value ?? null"
    @update:value="(next) => next !== null && setValue(next)"
  >
    <SelectTrigger :id="id" class="h-8 py-1 font-mono text-[0.8125rem]">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in variable.enum"
        :key="item"
        :value="item"
        class="font-mono text-[0.8125rem]"
      >
        {{ item }}
      </SelectItem>
    </SelectContent>
  </Select>
  <input
    v-else
    :id="id"
    :value="value ?? ''"
    :placeholder="example ?? t('Enter Value')"
    :class="inputClassName"
    @input="setValue(($event.target as HTMLInputElement).value)"
  />
</template>
