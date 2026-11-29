<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type Component, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../select";
import { useSelectTabsContext } from "./context";

defineOptions({ inheritAttrs: false });

/** Selects the tab shown in a card, like a media type. A single item renders as a plain label. */
const props = defineProps<
  {
    items: { label: string | Component; value: string }[];
    class?: HTMLAttributes["class"];
  } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const { value, setValue } = useSelectTabsContext();
const className = computed(() =>
  cn(
    "not-prose h-7 w-auto min-w-0 gap-1.5 border-0 bg-transparent px-1.5 py-0 text-[0.8125rem] font-medium *:min-w-0 hover:bg-fd-accent hover:text-fd-accent-foreground focus:ring-0 focus-visible:ring-2 focus-visible:ring-inset data-[state=open]:bg-fd-accent",
    props.class,
  ),
);
</script>

<template>
  <span v-if="items.length === 1" class="min-w-0 px-1.5 font-medium">
    <RenderNode :node="items[0]!.label" />
  </span>
  <Select
    v-else
    :items="items"
    :value="value"
    @update:value="(next) => setValue(next as string | null)"
  >
    <SelectTrigger :class="className" v-bind="$attrs">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="item in items" :key="item.value" :value="item.value">
        <RenderNode :node="item.label" />
      </SelectItem>
    </SelectContent>
  </Select>
</template>
