<script setup lang="ts">
const { size = "md", count = 1 } = defineProps<{ size?: string; count?: number }>();
</script>

<template>
  <span>{{ size }} {{ count }}</span>
</template>
