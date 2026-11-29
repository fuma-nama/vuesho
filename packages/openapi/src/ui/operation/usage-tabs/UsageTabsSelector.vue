<script setup lang="ts">
import { computed, h } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vuesho/api-docs/ui/components/select";
import { useExampleRequests, type ExampleRequest } from "@vuesho/openapi/client";

const t = useTranslations({ note: "operation page" });
const { items, selected, select } = useExampleRequests();

function renderItem(item: ExampleRequest) {
  return () =>
    h("div", [
      h("p", { class: "font-medium text-sm" }, item.name),
      h("p", { class: "text-fd-muted-foreground" }, item.description),
    ]);
}

const options = computed(() =>
  items.value.map((item) => ({ value: item.id, label: renderItem(item) })),
);
</script>

<template>
  <Select
    v-if="items.length !== 1"
    :items="options"
    :value="selected"
    @update:value="(v) => v !== null && select(v as string)"
  >
    <SelectTrigger
      :aria-label="t('Example request')"
      class="not-prose mb-4 rounded-xl bg-fd-card px-3"
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="item in options" :key="item.value" :value="item.value">
        <component :is="item.label" />
      </SelectItem>
    </SelectContent>
  </Select>
</template>
