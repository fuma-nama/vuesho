<script setup>
defineProps({
  /** The title. */
  title: { type: String, required: true },
  count: { type: Number, default: 1 },
});
</script>

<template>
  <h2>{{ title }} {{ count }}</h2>
</template>
