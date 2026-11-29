<script setup lang="ts">
import type { Component, PropType } from "vue";

/**
 * A group of fields in the overview, whose header stays on top while scrolling. `title` is also a slot of the same
 * name, and the slot `actions` goes at the end of its header.
 */
defineProps({
  icon: { type: [Object, Function] as PropType<Component>, required: true },
  title: { type: String, default: undefined },
  count: { type: Number, default: undefined },
});
defineSlots<{ default?: () => unknown; title?: () => unknown; actions?: () => unknown }>();
</script>

<template>
  <section class="border-b last:border-b-0">
    <div class="sticky top-0 z-10 flex h-10 items-center gap-2 border-b bg-fd-card ps-4 pe-4">
      <component :is="icon" class="size-3.5 shrink-0 text-fd-primary" />
      <h3 class="text-[0.8125rem] font-medium"><slot name="title">{{ title }}</slot></h3>
      <span v-if="count !== undefined" class="text-xs text-fd-muted-foreground tabular-nums">
        {{ count }}
      </span>
      <div class="flex min-w-0 flex-1 items-center justify-end gap-2"><slot name="actions" /></div>
    </div>
    <slot />
  </section>
</template>
