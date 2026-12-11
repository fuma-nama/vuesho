<script setup lang="ts">
import type { Box } from "./geometry";

defineProps<{ box: Box; shows: string[] }>();
</script>

<template>
  <svg :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" aria-hidden="true">
    <use v-for="id in shows" :key="id" :href="`#${id}`" />
  </svg>
</template>
