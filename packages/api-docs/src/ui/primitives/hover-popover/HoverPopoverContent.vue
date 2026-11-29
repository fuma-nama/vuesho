<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { PopoverContent, type PopoverContentProps } from "reka-ui";
import { useHoverPopover } from "./context";

// `as` is that of Reka UI, which `motion-v` also adds to `HTMLAttributes` by augmenting Vue's types.
/** The popup, which stays open while the mouse is over it. Its attributes go to `PopoverContent`, with its props. */
defineProps</* @vue-ignore */ PopoverContentProps & /* @vue-ignore */ Omit<HTMLAttributes, "as">>();
defineSlots<{ default?: () => unknown }>();
const ctx = useHoverPopover();
</script>

<template>
  <PopoverContent
    :collision-padding="5"
    @pointerenter="ctx.onPointerEnter"
    @pointerleave="ctx.onPointerLeave"
    @open-auto-focus="ctx.onOpenAutoFocus"
  >
    <slot />
  </PopoverContent>
</template>
