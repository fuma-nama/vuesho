<script setup lang="ts">
import type { VNodeChild } from "vue";
import { cn } from "cn";

defineProps<{ swapped: boolean }>();
defineSlots<{ from: () => VNodeChild; to: () => VNodeChild }>();
const layer =
  "col-start-1 row-start-1 flex transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
const hidden = "scale-50 opacity-0 blur-[2px]";
</script>

<template>
  <span class="inline-grid place-items-center">
    <span :aria-hidden="swapped" :class="cn(layer, swapped && hidden)"><slot name="from" /></span>
    <span :aria-hidden="!swapped" :class="cn(layer, !swapped && hidden)"><slot name="to" /></span>
  </span>
</template>
