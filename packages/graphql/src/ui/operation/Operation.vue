<script setup lang="ts">
import type { PropType } from "vue";
import { OperationProvider, type OperationKind } from "@vuesho/graphql/client";
import OperationContent from "./OperationContent.vue";

/** An operation of the page, with its arguments, its return type, its examples and the playground. */
defineProps({
  kind: { type: String as PropType<OperationKind>, required: true },
  name: { type: String, required: true },
  showTitle: { type: Boolean, default: false },
  showDescription: { type: Boolean, default: false },
});
</script>

<template>
  <OperationProvider :kind="kind" :name="name">
    <OperationContent :show-title="showTitle" :show-description="showDescription" />
  </OperationProvider>
</template>
