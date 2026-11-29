<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";

/** A field: its name on the left, its input filling the cell on the right. */
const props = withDefaults(
  defineProps<{
    name: string;
    required?: boolean;
    /** The id of the control that `name` labels. */
    htmlFor?: string;
    /** A cell without input, not highlighted on hover. */
    readOnly?: boolean;
  }>(),
  { required: false, readOnly: false },
);
const cellClassName = computed(() =>
  cn(
    "flex min-h-9 min-w-0 items-stretch text-[0.8125rem] transition-colors @max-sm:mx-4 @max-sm:overflow-hidden @max-sm:rounded-lg @max-sm:border @max-sm:bg-fd-secondary/50 @sm:min-h-10 @sm:border-s @sm:group-last/row:pb-1",
    !props.readOnly &&
      "hover:bg-fd-accent/40 has-focus-visible:border-fd-ring has-focus-visible:bg-fd-secondary",
  ),
);
</script>

<template>
  <div
    class="group/row grid border-b last:border-b-0 @max-sm:pb-3 @max-sm:last:pb-4 @sm:min-h-10 @sm:last:min-h-11 @sm:grid-cols-[minmax(9rem,1fr)_minmax(0,2fr)]"
  >
    <div
      class="flex min-w-0 items-center gap-1 py-2 ps-4 pe-3 @max-sm:pb-1.5 @sm:group-last/row:pb-3"
    >
      <label
        :for="htmlFor"
        :title="name"
        class="truncate font-mono text-[0.8125rem] text-fd-foreground"
      >
        {{ name }}
      </label>
      <span v-if="required" class="-ms-0.5 text-red-400">*</span>
    </div>
    <div :class="cellClassName"><slot /></div>
  </div>
</template>
