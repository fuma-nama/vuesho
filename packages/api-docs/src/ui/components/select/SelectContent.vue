<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { SelectContent as Content, SelectPortal, SelectViewport } from "reka-ui";
import SelectScrollDownButton from "./SelectScrollDownButton.vue";
import SelectScrollUpButton from "./SelectScrollUpButton.vue";

// The popup aligns its selected item with the trigger, as `alignItemWithTrigger` of Base UI does by default. `side`,
// `align` and `sideOffset` place it where that doesn't apply.
const props = withDefaults(
  defineProps<
    {
      class?: HTMLAttributes["class"];
      align?: "start" | "center" | "end";
      side?: "top" | "right" | "bottom" | "left";
      sideOffset?: number;
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { align: "start", side: "bottom", sideOffset: 4 },
);
// The `z-50` of the positioner of Base UI is on the content, since Reka UI gives the z-index of the content to its
// positioner.
const className = computed(() =>
  cn(
    "relative z-50 min-w-[calc(var(--reka-select-trigger-width)+--spacing(2))] overflow-hidden rounded-lg border bg-fd-popover text-fd-popover-foreground shadow-md",
    props.class,
  ),
);
</script>

<template>
  <SelectPortal>
    <Content :align="align" :side="side" :side-offset="sideOffset" :class="className">
      <SelectScrollUpButton />
      <SelectViewport class="p-1"><slot /></SelectViewport>
      <SelectScrollDownButton />
    </Content>
  </SelectPortal>
</template>
