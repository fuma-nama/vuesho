<script setup lang="ts">
import { OperationProvider } from "@vuesho/asyncapi/client";
import OperationContent from "./OperationContent.vue";

/** An operation of the page, with its playground. */
defineProps<{ id: string; showTitle?: boolean; showDescription?: boolean; anchor?: string }>();
</script>

<template>
  <OperationProvider :id="id">
    <OperationContent
      :show-title="showTitle"
      :show-description="showDescription"
      :anchor="anchor"
    />
  </OperationProvider>
</template>
