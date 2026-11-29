<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { TabsIndicator, TabsList, TabsTrigger } from "reka-ui";
import type { SegmentedItem } from "./types";

/** A pill switch with a sliding indicator, whose panels go in `<SegmentedPanel />`. */
const props = defineProps<
  { items: SegmentedItem[]; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const className = computed(() =>
  cn(
    "relative z-0 flex items-center rounded-lg bg-fd-secondary p-0.5 text-xs font-medium",
    props.class,
  ),
);
// The indicator of Reka UI measures the active tab for its size, thickness and position. Its top centers it, since the
// tabs are centered in the list.
</script>

<template>
  <TabsList :class="className">
    <TabsTrigger
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      class="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=active]:text-fd-foreground"
    >
      <RenderNode :node="item.label" />
    </TabsTrigger>
    <TabsIndicator
      class="absolute top-[calc(50%-var(--reka-tabs-indicator-thickness)/2)] left-0 -z-1 h-(--reka-tabs-indicator-thickness) w-(--reka-tabs-indicator-size) translate-x-(--reka-tabs-indicator-position) rounded-md bg-fd-background shadow-sm ring-1 ring-fd-border transition-[translate,width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none dark:bg-fd-accent"
    />
  </TabsList>
</template>
