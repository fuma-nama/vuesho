<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import {
  captionCodeBlock,
  ExampleActions,
  exampleCardClassName,
  ExampleHeader,
  ExampleSelect,
} from "@vuesho/api-docs/ui/components/example";
import { useExampleRequests, type ExampleRequest } from "@vuesho/openapi/client";
import { ClientCodeBlock } from "../../components/codeblock";
import { Markdown } from "../../components/markdown";
import { MethodLabel } from "../../components/method-label";

const t = useTranslations({ note: "operation page" });
const { items, selected, select } = useExampleRequests();
const item = computed(
  () => items.value.find((item) => item.id === selected.value) ?? items.value[0]!,
);
const parts = computed(() => {
  const requestData = item.value.data;
  const displayNames: Partial<Record<keyof ExampleRequest["data"], string>> = {
    body: t("Request Body"),
    cookie: t("Cookie Parameters"),
    header: t("Header Parameters"),
    query: t("Query Parameters"),
    path: t("Path Parameters"),
  };

  return Object.entries(displayNames).flatMap(([k, v]) => {
    const data = requestData[k as keyof ExampleRequest["data"]];
    if (!data || Object.keys(data).length === 0) return [];
    return [
      { key: k, json: JSON.stringify(data, null, 2), codeblock: { ...captionCodeBlock, title: v } },
    ];
  });
});
const selectItems = computed(() =>
  items.value.map((item) => ({
    value: item.id,
    label: item.id === "_default" ? t("Default") : item.name,
  })),
);
</script>

<template>
  <div :class="exampleCardClassName">
    <ExampleHeader :title="t('Example Requests')">
      <ExampleSelect
        v-if="items.length > 1"
        :items="selectItems"
        :value="item.id"
        :aria-label="t('Example request')"
        @update:value="select"
      />
    </ExampleHeader>
    <div class="shrink-0 px-4 py-3 text-[0.8125rem]">
      <MethodLabel :method="item.data.method" class="me-2 text-xs" />
      <span class="font-mono">{{ item.pathname }}</span>
      <div
        v-if="item.description"
        class="prose prose-xs prose-no-margin mt-1 text-fd-muted-foreground"
      >
        <Markdown :md="item.description" />
      </div>
    </div>
    <ClientCodeBlock
      v-for="part in parts"
      :key="part.key"
      lang="json"
      :code="part.json"
      :codeblock="part.codeblock"
    >
      <template v-if="part.key === 'body'" #actions="actions">
        <ExampleActions v-bind="actions">
          <span class="me-2 font-mono text-xs">{{ item.data.bodyMediaType }}</span>
        </ExampleActions>
      </template>
    </ClientCodeBlock>
  </div>
</template>
