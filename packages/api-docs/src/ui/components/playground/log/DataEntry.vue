<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { cn } from "cn";

/** Data sent or received, which expands to the slot `details`. The default slot is the content of its row. */
const props = defineProps<{
  /** The data came from the other side, so it slides in from the start. */
  received: boolean;
  disabled?: boolean;
}>();
defineSlots<{ default?: () => unknown; details?: () => unknown }>();
const open = shallowRef(false);
const className = computed(() =>
  cn(
    "border-b border-fd-border/60 motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:starting:opacity-0",
    // Entries slide in from the side of their sender.
    props.received ? "motion-safe:starting:-translate-x-2" : "motion-safe:starting:translate-x-2",
  ),
);
</script>

<template>
  <div :class="className">
    <button
      type="button"
      :aria-expanded="open"
      :disabled="disabled"
      class="flex w-full items-center gap-2 px-4 py-2 text-start text-xs transition-colors hover:bg-fd-accent/40 focus-visible:bg-fd-accent/40 focus-visible:outline-hidden"
      @click="open = !open"
    >
      <slot />
    </button>
    <slot v-if="open" name="details" />
  </div>
</template>
