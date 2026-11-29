<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { TabsContent as UnstyledTabsContent } from "../ui/tabs";

const props = defineProps<
  { value: string; id?: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const className = computed(() =>
  cn(
    "p-4 text-[0.9375rem] bg-fd-background rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring prose-no-margin data-[state=inactive]:hidden [&>figure:only-child]:-m-4 [&>figure:only-child]:border-none",
    props.class,
  ),
);
</script>

<template>
  <UnstyledTabsContent :id="id" :value="value" :class="className">
    <slot />
  </UnstyledTabsContent>
</template>
