<script setup lang="ts">
import { timeFormat } from "./format";

defineProps<{ time: number }>();
</script>

<template>
  <time class="shrink-0 tabular-nums">{{ timeFormat.format(time) }}</time>
</template>
