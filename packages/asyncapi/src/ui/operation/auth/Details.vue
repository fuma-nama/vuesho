<script setup lang="ts">
defineProps<{ title?: string }>();
</script>

<template>
  <div
    class="mt-2.5 overflow-hidden rounded-lg border bg-fd-secondary/50 text-[0.8125rem] not-prose"
  >
    <p v-if="title" class="border-b px-3 py-1.5 text-xs font-medium">{{ title }}</p>
    <dl class="flex flex-col gap-1.5 px-3 py-2"><slot /></dl>
  </div>
</template>
