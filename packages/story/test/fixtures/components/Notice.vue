<script setup lang="ts">
defineProps<{
  text: string;
  level?: "info" | "warn";
  value?: string | number;
  items?: string[];
  /** Throws when the notice renders. */
  broken?: boolean;
}>();
defineEmits<{ dismiss: [] }>();

function fail(): never {
  throw new Error("The notice is broken.");
}
</script>

<template>
  <p class="notice" :data-level="level">
    {{ broken ? fail() : text }}<span v-if="value !== undefined" class="value">{{ value }}</span
    ><span v-for="item in items" :key="item" class="item">{{ item }}</span><slot />
  </p>
</template>
