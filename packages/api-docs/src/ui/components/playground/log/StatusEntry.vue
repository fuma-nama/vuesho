<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";
import LogTime from "./LogTime.vue";

/** A change of the connection, like opened or failed. `label` is also a slot of the same name. */
const props = withDefaults(
  defineProps<{
    label?: string;
    detail?: string;
    time: number;
    error?: boolean;
    /** Wraps the detail on up to three lines, instead of truncating it. */
    wrap?: boolean;
  }>(),
  { error: false, wrap: false },
);
const className = computed(() =>
  cn(
    "flex items-baseline gap-2 px-4 py-1.5 text-xs text-fd-muted-foreground motion-safe:transition-opacity motion-safe:duration-300 motion-safe:starting:opacity-0",
    props.error && "text-red-600 dark:text-red-400",
  ),
);
const detailClassName = computed(() =>
  cn(
    "min-w-0 flex-1 font-mono",
    props.wrap ? "line-clamp-3 whitespace-pre-wrap wrap-break-word" : "truncate",
  ),
);
</script>

<template>
  <div :class="className">
    <span class="shrink-0 font-medium"><slot name="label">{{ label }}</slot></span>
    <span :class="detailClassName" :title="detail">{{ detail }}</span>
    <LogTime :time="time" />
  </div>
</template>
