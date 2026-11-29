<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { badgeVariants, type BadgeColor } from "./variants";

const props = defineProps<
  { color?: BadgeColor | null; class?: HTMLAttributes["class"] } & /* @vue-ignore */ Omit<
    HTMLAttributes,
    "color"
  >
>();
const className = computed(() => cn(badgeVariants({ color: props.color }), props.class));
</script>

<template>
  <span :class="className"><slot /></span>
</template>
