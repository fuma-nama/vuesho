<script setup lang="ts">
import { watchEffect, type ButtonHTMLAttributes } from "vue";
import { PopoverTrigger } from "reka-ui";
import { useHoverPopover } from "./context";

/** Opens the popup on a click, and on a hover of the mouse after `delay`. Its attributes go to `PopoverTrigger`. */
const props = withDefaults(
  defineProps<
    {
      /** In milliseconds, before a hover opens the popup. */
      delay?: number;
      /** In milliseconds, before the popup closes once the mouse leaves the trigger and the popup. */
      closeDelay?: number;
    } & /* @vue-ignore */ ButtonHTMLAttributes
  >(),
  { delay: 300, closeDelay: 0 },
);
defineSlots<{ default?: () => unknown }>();
const ctx = useHoverPopover();
watchEffect(() => {
  ctx.delay.value = props.delay;
  ctx.closeDelay.value = props.closeDelay;
});
</script>

<template>
  <PopoverTrigger
    @pointerenter="ctx.onPointerEnter"
    @pointerleave="ctx.onPointerLeave"
    @click.capture="ctx.onTriggerClick"
  >
    <slot />
  </PopoverTrigger>
</template>
