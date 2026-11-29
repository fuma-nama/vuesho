<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { PopoverContent, PopoverPortal, type PopoverContentProps } from "reka-ui";
import { cn } from "cn";
import { usePopupContext } from "./context";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<
    Pick<PopoverContentProps, "align" | "side" | "sideOffset"> & {
      class?: HTMLAttributes["class"];
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { side: "bottom", align: "center", sideOffset: 4 },
);
const ctx = usePopupContext();
// Base UI's positioner has the class `fd-twoslash-popover-positioner`. Reka UI's popover has no element of its own for
// it: its wrapper takes the z-index of the content, which `fd-twoslash-popover` sets (`css/twoslash.css`).
const className = computed(() => cn("fd-twoslash-popover", props.class));
</script>

<template>
  <PopoverPortal>
    <!-- The focus stays where it is: it moves neither into the popup when it opens, nor back when it closes. -->
    <PopoverContent
      :collision-padding="5"
      :side="side"
      :align="align"
      :side-offset="sideOffset"
      :class="className"
      @open-auto-focus.prevent
      @close-auto-focus.prevent
      @pointerenter="ctx.handleOpen"
      @pointerleave="ctx.handleClose"
      v-bind="$attrs"
    >
      <slot />
    </PopoverContent>
  </PopoverPortal>
</template>
