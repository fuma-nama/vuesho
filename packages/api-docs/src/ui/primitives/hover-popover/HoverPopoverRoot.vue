<script setup lang="ts">
import { onBeforeUnmount, provide, shallowRef } from "vue";
import { PopoverRoot } from "reka-ui";
import { HoverPopoverKey } from "./context";

defineSlots<{ default?: () => unknown }>();

const open = shallowRef(false);
const delay = shallowRef(300);
const closeDelay = shallowRef(0);
let hovered = false;
let pinning = false;
let timer: number | undefined;

function schedule(next: boolean, ms: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    hovered = next;
    open.value = next;
  }, ms);
}

function onOpenChange(next: boolean) {
  window.clearTimeout(timer);
  const pinned = pinning;
  pinning = false;
  hovered = false;
  if (pinned && !next) return;
  open.value = next;
}

provide(HoverPopoverKey, {
  delay,
  closeDelay,
  onPointerEnter(event) {
    if (event.pointerType !== "mouse") return;
    if (open.value) window.clearTimeout(timer);
    else schedule(true, delay.value);
  },
  onPointerLeave(event) {
    if (event.pointerType === "mouse" && (hovered || !open.value)) {
      schedule(false, closeDelay.value);
    }
  },
  // This runs before the toggle of the trigger, which listens to the click as it bubbles.
  onTriggerClick() {
    pinning = hovered;
  },
  onOpenAutoFocus(event) {
    if (hovered) event.preventDefault();
  },
});
onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <PopoverRoot :open="open" @update:open="onOpenChange"><slot /></PopoverRoot>
</template>
