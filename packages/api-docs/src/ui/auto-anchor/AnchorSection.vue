<script setup lang="ts">
import { computed, provide } from "vue";
import { AnchorKey, useAnchorId } from "./context";

/** Appends segments to the anchor IDs below. */
const props = defineProps<{ segments: string[] }>();
const id = useAnchorId(() => props.segments);
provide(
  AnchorKey,
  computed(() => id.value ?? ""),
);
</script>

<template>
  <slot />
</template>
