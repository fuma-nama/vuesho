<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";

/** The type of a field and the actions on it, like changing its type or unsetting it. `type` is also a slot. */
const props = withDefaults(defineProps<{ type?: string; quiet?: boolean }>(), { quiet: false });
defineSlots<{ type?: () => unknown; action?: () => unknown }>();
const className = computed(() =>
  cn(
    "flex h-6 shrink-0 items-stretch overflow-hidden rounded-md border bg-fd-secondary font-mono text-xs",
    props.quiet ? "text-fd-muted-foreground/70" : "text-fd-muted-foreground",
  ),
);
</script>

<template>
  <span :class="className">
    <slot name="type">
      <span
        v-if="type !== undefined"
        class="max-w-40 truncate px-1.5 leading-[1.375rem]"
        :title="type"
      >
        {{ type }}
      </span>
    </slot>
    <slot name="action" />
  </span>
</template>
