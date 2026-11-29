<script setup lang="ts">
import { cn } from "cn";
import { segmentClassName } from "./shared";

defineProps<{ label: string; tabIndex?: number }>();
const emit = defineEmits<{ click: [event: MouseEvent] }>();
const className = cn(segmentClassName, "w-6 justify-center [&_svg]:size-3");
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    :tabindex="tabIndex"
    :class="className"
    @click="(event) => emit('click', event)"
  >
    <slot />
  </button>
</template>
