<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, type HTMLAttributes } from "vue";
import {
  ScrollAreaCorner,
  ScrollAreaRoot,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "reka-ui";
import { cn } from "cn";
import { useHasOverflow } from "../../../utils/use-has-overflow";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
// Base UI's scroll area has a `hovering` state, and Reka UI's scrollbar has none, so it is tracked here.
const hovering = shallowRef(false);
const scrollArea = useTemplateRef<InstanceType<typeof ScrollAreaRoot>>("scrollArea");
const hasOverflow = useHasOverflow(() => scrollArea.value?.viewport);

const className = computed(() => cn("min-h-0 flex-1", props.class));
const scrollbarClass = computed(() =>
  cn("flex h-full w-1.5 select-none transition-opacity", !hovering.value && "opacity-0"),
);

function onPointerEnterOrMove(e: PointerEvent) {
  if (e.pointerType !== "touch") hovering.value = true;
}
</script>

<template>
  <ScrollAreaRoot
    ref="scrollArea"
    type="auto"
    :class="className"
    @pointerenter="onPointerEnterOrMove"
    @pointermove="onPointerEnterOrMove"
    @pointerleave="hovering = false"
  >
    <!-- An object, since the type of Reka UI's viewport doesn't declare the attribute it takes. -->
    <ScrollAreaViewport
      as-child
      v-bind="{ tabindex: hasOverflow ? 0 : -1 }"
      class="size-full rounded-[inherit] p-4 overscroll-contain mask-[linear-gradient(to_bottom,transparent,white_12px,white_calc(100%-12px),transparent)]"
    >
      <div class="flex flex-col gap-0.5"><slot /></div>
    </ScrollAreaViewport>
    <ScrollAreaCorner />
    <ScrollAreaScrollbar :class="scrollbarClass">
      <ScrollAreaThumb class="relative flex-1 rounded-full bg-fd-border" />
    </ScrollAreaScrollbar>
  </ScrollAreaRoot>
</template>
