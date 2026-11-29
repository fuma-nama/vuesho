<script setup lang="ts">
/** `value` is a slot. */
defineProps<{ label: string }>();
defineSlots<{ value?: () => unknown }>();
</script>

<template>
  <div
    class="grid grid-cols-1 gap-1 border-t border-fd-border/60 px-3 py-2.5 first:border-t-0 @sm:grid-cols-[minmax(8rem,11rem)_minmax(0,1fr)] @sm:gap-4"
  >
    <dt class="text-[0.8125rem] text-fd-muted-foreground">{{ label }}</dt>
    <dd class="min-w-0 text-[0.8125rem]"><slot name="value" /></dd>
  </div>
</template>
