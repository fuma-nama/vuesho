<script setup lang="ts">
import { computed, shallowRef, type HTMLAttributes, type PropType } from "vue";
import { Check, ChevronDown } from "../../../icons";
import { cn } from "cn";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import type { ServerOption } from "./types";

/**
 * Selects the server in a popover, whose default slot goes below its options, like `<ServerVariables />`. `label`, the
 * trigger like the URL of the selected server, and `title`, above the options, are also slots of the same name.
 */
const props = defineProps({
  label: { type: String, default: undefined },
  title: { type: String, default: undefined },
  options: { type: Array as PropType<ServerOption[]>, required: true },
  value: { type: String, default: undefined },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const emit = defineEmits<{ "update:value": [value: string] }>();
const open = shallowRef(false);
const triggerClassName = computed(() =>
  cn(
    "group flex min-w-0 shrink items-center gap-1.5 rounded-lg px-1.5 py-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground",
    props.class,
  ),
);

function optionClass(selected: boolean) {
  return cn(
    "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-start focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:outline-hidden focus-visible:ring-inset",
    selected
      ? "bg-fd-accent text-fd-accent-foreground"
      : "hover:bg-fd-accent/50 hover:text-fd-accent-foreground",
  );
}

function select(option: ServerOption) {
  if (option.value !== props.value) emit("update:value", option.value);
  if (!option.hasVariables) open.value = false;
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger :class="triggerClassName">
      <span class="truncate"><slot name="label">{{ label }}</slot></span>
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180"
      />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :collision-padding="5"
        side="bottom"
        align="start"
        :side-offset="8"
        class="z-50 flex max-h-(--reka-popover-content-available-height) w-[min(26rem,calc(100vw-2rem))] origin-(--reka-popover-content-transform-origin) flex-col overflow-y-auto rounded-xl border bg-fd-popover p-1 text-sm text-fd-popover-foreground shadow-lg transition-[opacity,scale] duration-150 ease-out outline-hidden data-[state=closed]:animate-fd-popover-out starting:scale-95 starting:opacity-0"
      >
        <p class="px-2.5 pt-1.5 pb-1 text-xs font-medium text-fd-muted-foreground">
          <slot name="title">{{ title }}</slot>
        </p>
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          :aria-pressed="option.value === value"
          :class="optionClass(option.value === value)"
          @click="select(option)"
        >
          <span class="min-w-0 flex-1"><RenderNode :node="option.label" /></span>
          <Check v-if="option.value === value" class="mt-0.5 size-3.5 shrink-0 text-fd-primary" />
        </button>
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
