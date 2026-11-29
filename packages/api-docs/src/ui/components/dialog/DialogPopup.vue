<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { DialogContent, DialogOverlay, DialogPortal } from "reka-ui";

/** The popup of a dialog: a window on larger screens, and the full screen on smaller ones. */
const props = defineProps<{ class?: HTMLAttributes["class"] }>();
// The popup of Base UI transitions from `data-starting-style` to `data-ending-style`, but Reka UI waits for a CSS
// animation before it unmounts the content. So the start is `@starting-style`, and the end an animation of the closed
// state.
const className = computed(() =>
  cn(
    "fixed inset-0 z-50 flex flex-col overflow-hidden bg-fd-background text-fd-foreground outline-hidden transition-[opacity,scale] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] data-[state=closed]:animate-fd-dialog-popup-out starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-opacity sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:shadow-2xl",
    props.class,
  ),
);
</script>

<template>
  <DialogPortal>
    <DialogOverlay
      class="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs transition-opacity duration-200 data-[state=closed]:animate-fd-dialog-backdrop-out starting:opacity-0"
    />
    <!-- No dialog of the API docs has a description: Base UI leaves out `aria-describedby` then, while Reka UI asks
      to set it to `undefined`. -->
    <DialogContent as-child>
      <div :aria-describedby="undefined" :class="className">
        <slot />
      </div>
    </DialogContent>
  </DialogPortal>
</template>
