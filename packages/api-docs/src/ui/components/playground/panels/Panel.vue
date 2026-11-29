<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";
import { motionClassNames, transitionClassName, type Motion } from "./classes";

/** A panel over the overview, whose content animates in when `id` changes. The slot `nav` goes above it. */
const props = defineProps<{ id: string; motion: Motion }>();
defineSlots<{ default?: () => unknown; nav?: () => unknown }>();
const className = computed(() =>
  cn(
    "fd-scroll-container min-h-0 flex-1 overflow-y-auto starting:opacity-0",
    transitionClassName,
    motionClassNames[props.motion],
  ),
);
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-col wrap-break-word [grid-area:1/1]">
    <slot name="nav" />
    <div :key="id" :class="className"><slot /></div>
  </div>
</template>
