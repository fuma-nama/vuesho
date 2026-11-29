<script setup lang="ts">
import { computed, type Component } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { useOperation, useRenderContext } from "@vuesho/openapi/client";
import CodeUsages from "./CodeUsages.vue";
import DefaultAPIExampleLayout from "./DefaultAPIExampleLayout.vue";
import ResponseTabs from "./ResponseTabs.vue";
import UsageTabsSelector from "./UsageTabsSelector.vue";

const ctx = useRenderContext();
const t = useTranslations({ note: "operation page" });
const info = useOperation();
const selectable = computed(() => !info.value.operation["x-exclusiveCodeSample"]);
const layout = computed<Component>(
  () => ctx.components.APIExampleLayout ?? DefaultAPIExampleLayout,
);
</script>

<template>
  <component :is="layout">
    <!-- The default usage tabs select the example requests in their title. -->
    <template #selector>
      <UsageTabsSelector v-if="ctx.components.APIExampleUsageTabs && selectable" />
    </template>
    <template #usage-tabs>
      <component
        :is="ctx.components.APIExampleUsageTabs"
        v-if="ctx.components.APIExampleUsageTabs"
        :generators="info.codeUsages"
      />
      <CodeUsages v-else :title="t('Example Request')" :select-example="selectable" class="mb-4" />
    </template>
    <template #response-tabs>
      <ResponseTabs />
    </template>
  </component>
</template>
