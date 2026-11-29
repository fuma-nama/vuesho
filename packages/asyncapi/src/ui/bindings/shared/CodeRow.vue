<script setup lang="ts">
import Row from "./Row.vue";

/** A row of text as code, hidden when empty. A boolean renders no text, as a React node. */
defineProps<{ label: string; value?: string | number | boolean }>();
</script>

<template>
  <Row v-if="value" :label="label">
    <template #value>
      <code class="text-xs">{{ typeof value === "boolean" ? undefined : value }}</code>
    </template>
  </Row>
</template>
