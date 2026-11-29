<script setup lang="ts">
import { computed, h } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { SelectTab, SelectTabs, SelectTabTrigger } from "@vuesho/api-docs/ui/components/select-tab";
import type { SecurityRequirement } from "@vuesho/asyncapi/client";
import SchemeRow from "./SchemeRow.vue";

const props = defineProps<{ items: SecurityRequirement[] }>();
const t = useTranslations({ note: "operation page" });
const options = computed(() =>
  props.items.map((item, i) => ({
    value: String(i),
    label: () => h("code", { class: "truncate" }, item.id),
  })),
);
</script>

<template>
  <SelectTabs default-value="0">
    <div class="overflow-hidden rounded-xl border bg-fd-card">
      <div class="flex h-9 items-center border-b ps-1.5 pe-1 text-[0.8125rem] not-prose">
        <SelectTabTrigger :aria-label="t('Security scheme')" :items="options" />
      </div>
      <SelectTab v-for="(item, i) in items" :key="i" :value="String(i)" class="px-3">
        <SchemeRow :scheme="item.scheme" />
      </SelectTab>
    </div>
  </SelectTabs>
</template>
