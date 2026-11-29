<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";
import { transitionClassName } from "./classes";

/** The overview of fields, which stays under the panels and keeps its scroll position. */
const props = defineProps<{ covered: boolean }>();
const className = computed(() =>
  cn(
    "fd-scroll-container min-h-0 overflow-y-auto [grid-area:1/1]",
    transitionClassName,
    props.covered && "invisible opacity-0 motion-safe:-translate-x-6",
  ),
);
</script>

<template>
  <div :class="className"><slot /></div>
</template>
