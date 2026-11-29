<script setup lang="ts">
import Detail from "./Detail.vue";

defineProps<{ label: string; url?: string }>();
</script>

<template>
  <Detail v-if="url" :label="label">
    <code class="break-all">{{ url }}</code>
  </Detail>
</template>
