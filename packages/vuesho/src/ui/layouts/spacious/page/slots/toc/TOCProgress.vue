<script setup lang="ts">
import { computed, type SVGAttributes } from "vue";
import { useItems } from "../../../../../toc";

/** The other attributes reach the `<svg>`. */
const props = withDefaults(defineProps<{ size?: number } & /* @vue-ignore */ SVGAttributes>(), {
  size: 16,
});

const items = useItems();
const value = computed(
  () => (items.value.findLastIndex((item) => item.active) + 1) / Math.max(1, items.value.length),
);
const circle = computed(() => ({
  cx: props.size / 2,
  cy: props.size / 2,
  r: props.size / 2 - 1.5,
  fill: "none",
  "stroke-width": 1.5,
}));
const circumference = computed(() => 2 * Math.PI * circle.value.r);
</script>

<template>
  <svg
    role="progressbar"
    :viewBox="`0 0 ${size} ${size}`"
    :width="size"
    :height="size"
    :aria-valuenow="value"
    :aria-valuemin="0"
    :aria-valuemax="1"
  >
    <circle v-bind="circle" class="stroke-current/25" />
    <circle
      v-bind="circle"
      stroke="currentColor"
      stroke-linecap="round"
      :stroke-dasharray="circumference"
      :stroke-dashoffset="circumference * (1 - value)"
      :transform="`rotate(-90 ${circle.cx} ${circle.cy})`"
      class="transition-[stroke-dashoffset] duration-300"
    />
  </svg>
</template>
