<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import type { ConnectionStatus } from "./types";

/** The state of a connection. It pops when `activity` changes, like the light of a network port. */
const props = defineProps<{
  status: ConnectionStatus;
  activity?: number;
  label?: string;
  class?: HTMLAttributes["class"];
}>();
const className = computed(() =>
  cn(
    "size-2 shrink-0 rounded-full transition-[background-color,scale] duration-300",
    props.status === "closed" && "bg-fd-muted-foreground/50",
    props.status === "connecting" && "bg-amber-500 motion-safe:animate-pulse",
    props.status === "open" &&
      "bg-green-500 ring-3 ring-green-500/20 motion-safe:starting:scale-150",
    props.class,
  ),
);
</script>

<template>
  <span :key="activity" :role="label ? 'img' : undefined" :aria-label="label" :class="className" />
</template>
