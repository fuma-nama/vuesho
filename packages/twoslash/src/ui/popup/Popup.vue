<script setup lang="ts">
import { provide, shallowRef, useId } from "vue";
import { PopoverRoot } from "reka-ui";
import { opening, PopupKey } from "./context";

const props = withDefaults(defineProps<{ openDelay?: number; closeDelay?: number }>(), {
  openDelay: 200,
  closeDelay: 100,
});
const triggerId = useId();
const open = shallowRef(false);
let openTimeout: number | undefined;
let closeTimeout: number | undefined;
const close = () => {
  open.value = false;
};

provide(PopupKey, {
  triggerId,
  open,
  handleOpen(e) {
    if (e.pointerType === "touch") return;
    if (closeTimeout) clearTimeout(closeTimeout);
    const openPopup = () => {
      opening.close?.();
      opening.close = close;
      open.value = true;
    };

    if (opening.close) {
      openPopup();
      return;
    }

    openTimeout = window.setTimeout(openPopup, props.openDelay);
  },
  handleClose(e) {
    if (e.pointerType === "touch") return;
    if (openTimeout) clearTimeout(openTimeout);

    closeTimeout = window.setTimeout(() => {
      close();
      opening.close = undefined;
    }, props.closeDelay);
  },
});
</script>

<template>
  <PopoverRoot v-model:open="open"><slot /></PopoverRoot>
</template>
