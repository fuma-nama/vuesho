<script setup lang="ts">
import type { Item } from "./types";

defineProps<{ items: Item[] }>();
</script>

<template>
  <ul>
    <li v-for="item in items" :key="item.label">{{ item.label }}</li>
  </ul>
</template>
