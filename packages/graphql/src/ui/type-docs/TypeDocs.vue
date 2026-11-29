<script setup lang="ts">
import { TypeProvider } from "@vuesho/graphql/client";
import TypeDocsContent from "./TypeDocsContent.vue";

/** A named type of the page, with its fields or values, its usages and its SDL. */
defineProps({
  name: { type: String, required: true },
  showTitle: { type: Boolean, default: false },
  showDescription: { type: Boolean, default: false },
});
</script>

<template>
  <TypeProvider :name="name">
    <TypeDocsContent :show-title="showTitle" :show-description="showDescription" />
  </TypeProvider>
</template>
