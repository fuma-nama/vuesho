<script setup lang="ts">
import { useExampleRequests, useOperation, useRenderContext } from "@vuesho/openapi/client";
import RequestTabsDefaultContent from "./RequestTabsDefaultContent.vue";

const ctx = useRenderContext();
const info = useOperation();
const { items } = useExampleRequests();
</script>

<template>
  <template v-if="info.operation.requestBody">
    <component
      :is="ctx.components.RequestTabs"
      v-if="ctx.components.RequestTabs"
      :items="items"
      :route="info.path"
      :method="info.method"
      :path-item="info.pathItem"
      :operation="info.operation"
    />
    <RequestTabsDefaultContent v-else />
  </template>
</template>
