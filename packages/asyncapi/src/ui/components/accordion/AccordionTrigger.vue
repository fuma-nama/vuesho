<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { ChevronRight } from "../../icons";
import { cn } from "cn";
import { AccordionTrigger as Primitive } from "reka-ui";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const className = computed(() =>
  cn(
    "flex flex-1 items-center gap-1 text-start group/accordion py-2 focus-visible:outline-hidden",
    props.class,
  ),
);
</script>

<template>
  <Primitive :class="className">
    <ChevronRight
      class="size-3.5 text-fd-muted-foreground shrink-0 transition-transform group-data-[state=open]/accordion:rotate-90"
    />
    <slot />
  </Primitive>
</template>
