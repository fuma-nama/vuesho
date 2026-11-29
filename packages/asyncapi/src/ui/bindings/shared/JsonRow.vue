<script setup lang="ts">
import JsonValue from "./JsonValue.vue";
import Row from "./Row.vue";

defineProps<{ label: string; value: unknown }>();
</script>

<template>
  <Row v-if="value" :label="label">
    <template #value>
      <JsonValue :value="value" />
    </template>
  </Row>
</template>
