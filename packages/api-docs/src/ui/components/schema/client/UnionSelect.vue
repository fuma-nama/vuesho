<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { SchemaUnion } from "@vuesho/api-docs/json-schema";
import { useTranslations } from "vuesho/ui/translate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";

const props = defineProps({ union: { type: Object as PropType<SchemaUnion>, required: true } });
const t = useTranslations({ note: "schema UI" });
const items = computed(() =>
  props.union.schema.items.map((item) => ({ label: item.name, value: item.$type })),
);
</script>

<template>
  <Select
    :items="items"
    :value="union.value"
    @update:value="(next) => next && union.select(next as string)"
  >
    <SelectTrigger
      :aria-label="t('Schema variant')"
      class="h-7 w-auto min-w-0 gap-1 border-0 bg-transparent px-1.5 py-0 text-[0.8125rem] font-medium text-fd-foreground hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 focus-visible:ring-inset data-[state=open]:bg-fd-accent"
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
