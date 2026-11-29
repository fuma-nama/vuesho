<script setup lang="ts">
import CodeRow from "./CodeRow.vue";
import Fields from "./Fields.vue";

defineProps<{ binding: { destination?: string; destinationType?: string } }>();
</script>

<template>
  <Fields>
    <CodeRow label="Destination" :value="binding.destination" />
    <CodeRow label="Destination Type" :value="binding.destinationType" />
  </Fields>
</template>
