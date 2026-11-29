<script setup lang="ts">
import { onBeforeUnmount, provide, shallowRef } from "vue";
import { PopoverRoot } from "reka-ui";
import { HoverPopoverKey } from "./context";

defineSlots<{ default?: () => unknown }>();

const open = shallowRef(false);
const delay = shallowRef(300);
const closeDelay = shallowRef(0);
/** Whether the popup is open from a hover rather than a click. */
let hovered = false;
/** A click on the trigger of a popup opened by hover keeps it open, as in Base UI. */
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
  // A click that pins the popup open doesn't toggle it closed.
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
    if (event.pointerType === "mouse" && (hovered || !open.value))
      schedule(false, closeDelay.value);
  },
  // This runs before the toggle of the trigger, which listens to the click as it bubbles.
  onTriggerClick() {
    pinning = hovered;
  },
  // A hover leaves the focus where it is.
  onOpenAutoFocus(event) {
    if (hovered) event.preventDefault();
  },
});
onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <PopoverRoot :open="open" @update:open="onOpenChange"><slot /></PopoverRoot>
</template>
