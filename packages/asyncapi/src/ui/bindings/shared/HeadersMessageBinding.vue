<script setup lang="ts">
import Fields from "./Fields.vue";
import SchemaRow from "./SchemaRow.vue";

defineProps<{ binding: { headers?: unknown } }>();
</script>

<template>
  <Fields>
    <SchemaRow label="Headers" name="headers" :value="binding.headers" />
  </Fields>
</template>
