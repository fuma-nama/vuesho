<script setup lang="ts">
import { computed, inject, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { ChevronDown } from "../../../../../icons";
import * as Base from "vuesho/ui/components/toc";
import { CollapsibleTrigger } from "vuesho/ui/components/ui/collapsible";
import { useTreePath } from "vuesho/ui/contexts/tree";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { TocPopoverKey } from "./context";
import ProgressCircle from "./ProgressCircle.vue";
import { RenderNode } from "vuesho/ui/layouts/shared";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const t = useTranslations({ note: "table of contents" });
const { open } = inject(TocPopoverKey)!;
const items = Base.useItems();
const selectedIdx = computed(() => items.value.findIndex((item) => item.active));
const treePath = useTreePath();
const path = computed(() => treePath.value.at(-1));
const current = computed(() => (open.value ? -1 : selectedIdx.value));

function labelClass(index: number, current: number): string {
  return cn(
    "col-start-1 row-start-1 truncate transition-[translate,opacity,visibility] duration-100 ease-out motion-reduce:transition-none",
    // A literal `translate`, as Safari ignores the variables of Tailwind's `translate-*` in `@starting-style`.
    "starting:[translate:0_--spacing(2.5)] starting:opacity-0",
    index === current ? "delay-100" : "invisible opacity-0",
    index < current && "-translate-y-2.5",
    index > current && "translate-y-2.5",
  );
}

const className = computed(() =>
  cn(
    "flex w-full h-8.5 items-center text-sm text-fd-muted-foreground gap-2.5 px-2 text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring [&_svg]:size-4",
    props.class,
  ),
);
const circleClass = computed(() => cn("shrink-0", open.value && "text-fd-primary"));
const labelsClass = computed(() => cn("grid flex-1", open.value && "text-fd-popover-foreground"));
const chevronClass = computed(() =>
  cn("shrink-0 transition-transform", open.value && "rotate-180"),
);
</script>

<template>
  <CollapsibleTrigger :class="className" data-toc-popover-trigger="">
    <ProgressCircle
      :value="(items.findLastIndex((item) => item.active) + 1) / Math.max(1, items.length)"
      :max="1"
      :class="circleClass"
    />
    <span :class="labelsClass">
      <span :key="path?.$id ?? ':toc'" :class="labelClass(-1, current)">
        <RenderNode v-if="path" :node="path.name" />
        <template v-else>{{ t("On this page") }}</template>
      </span>
      <span v-for="(item, i) in items" :key="item.original.url" :class="labelClass(i, current)">
        <RenderNode :node="item.original.title" />
      </span>
    </span>

    <ChevronDown :class="chevronClass" />
  </CollapsibleTrigger>
</template>
