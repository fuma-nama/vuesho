<script setup lang="ts">
import { useRenderContext, useResponseExamples } from "@vuesho/openapi/client";
import ResponseTabsDefaultContent from "./ResponseTabsDefaultContent.vue";

const ctx = useRenderContext();
const tabs = useResponseExamples();
</script>

<template>
  <template v-if="tabs.length > 0">
    <component :is="ctx.components.ResponseTabs" v-if="ctx.components.ResponseTabs" :tabs="tabs" />
    <ResponseTabsDefaultContent v-else :tabs="tabs" />
  </template>
</template>
