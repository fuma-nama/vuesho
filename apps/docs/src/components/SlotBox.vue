<script setup lang="ts">
import type { Box } from "./slot-map";

defineProps<{ box: Box }>();
</script>

<template>
  <code
    v-if="box.slot && !box.children"
    class="self-start rounded-md border border-fd-border bg-fd-card px-1.5 py-0.5 font-mono text-xs text-fd-foreground"
    >{{ box.slot }}</code
  >
  <p v-else-if="box.note" class="m-0 text-xs text-fd-muted-foreground">{{ box.note }}</p>
  <div
    v-else
    class="flex min-w-0 gap-2"
    :class="[
      box.columns
        ? 'grid grid-cols-1 @xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_minmax(0,10rem)]'
        : box.row
          ? 'flex-row flex-wrap items-center'
          : 'flex-col',
      (box.slot || box.label) && [
        'rounded-lg border p-2.5',
        box.wrap ? 'border-fd-primary/50 bg-fd-primary/5' : 'border-fd-border bg-fd-background',
      ],
    ]"
  >
    <code v-if="box.slot" class="font-mono text-xs font-medium text-fd-primary">{{
      box.slot
    }}</code>
    <p v-else-if="box.label" class="m-0 text-xs font-medium text-fd-muted-foreground">
      {{ box.label }}
    </p>
    <SlotBox v-for="(child, i) in box.children" :key="i" :box="child" />
  </div>
</template>
