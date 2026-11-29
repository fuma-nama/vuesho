<script setup lang="ts">
const orbit = [1.6, 1.35, 1.15, 1, 0.85, 0.72, 0.6].map((r, i) => {
  const angle = (-i * 32 * Math.PI) / 180;
  return { cx: 8 + 5.5 * Math.sin(angle), cy: 8 - 5.5 * Math.cos(angle), r, opacity: 1 - i * 0.12 };
});
</script>

<template>
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    class="size-4 shrink-0 text-fd-primary motion-safe:animate-spin motion-safe:[animation-duration:1.2s]"
  >
    <circle v-for="(dot, i) in orbit" :key="i" v-bind="dot" fill="currentColor" />
  </svg>
</template>
