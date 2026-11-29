<script setup lang="ts">
import type { PropType } from "vue";
import type { HttpMethods, OperationObject, PathItemObject } from "@vuesho/openapi";
import { OperationProvider } from "@vuesho/openapi/client";
import OperationContent from "./OperationContent.vue";

/** An operation or a webhook of the page, with its examples and, for an operation, the playground. */
defineProps({
  type: { type: String as PropType<"operation" | "webhook">, required: true },
  path: { type: String, required: true },
  method: { type: String as PropType<HttpMethods>, required: true },
  operation: { type: Object as PropType<OperationObject>, required: true },
  pathItem: { type: Object as PropType<PathItemObject>, required: true },
  showTitle: { type: Boolean, default: false },
  showDescription: { type: Boolean, default: false },
  headingLevel: { type: Number, default: 2 },
});
</script>

<template>
  <OperationProvider
    :type="type"
    :path="path"
    :method="method"
    :operation="operation"
    :path-item="pathItem"
  >
    <OperationContent
      :show-title="showTitle"
      :show-description="showDescription"
      :heading-level="headingLevel"
    />
  </OperationProvider>
</template>
