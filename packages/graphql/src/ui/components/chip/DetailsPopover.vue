<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { PopoverPortal } from "reka-ui";
import * as HoverPopover from "@vuesho/api-docs/ui/primitives/hover-popover";
import { chipClassName } from "./classes";

/** A chip that opens its slot `details` on a hover, a click or the keyboard. The default slot is the chip. */
const props = defineProps<{ class?: HTMLAttributes["class"] }>();
defineSlots<{ default?: () => unknown; details?: () => unknown }>();
const triggerClassName = computed(() =>
  cn(
    chipClassName,
    "transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground",
    props.class,
  ),
);
// The popup transitions from `@starting-style`, and Reka UI waits for the animation of the closed state to unmount it.
const popupClassName =
  "z-50 w-max max-w-[min(18rem,calc(100vw-2rem))] origin-(--reka-popover-content-transform-origin) rounded-xl border bg-fd-popover p-3 text-fd-popover-foreground shadow-lg outline-hidden transition-[opacity,scale] duration-150 ease-out data-[state=closed]:animate-fd-popover-out starting:scale-95 starting:opacity-0 motion-reduce:transition-none";
</script>

<template>
  <HoverPopover.Root>
    <HoverPopover.Trigger :delay="200" :close-delay="100" :class="triggerClassName">
      <slot />
    </HoverPopover.Trigger>
    <PopoverPortal>
      <HoverPopover.Content side="bottom" align="start" :side-offset="6" :class="popupClassName">
        <slot name="details" />
      </HoverPopover.Content>
    </PopoverPortal>
  </HoverPopover.Root>
</template>
