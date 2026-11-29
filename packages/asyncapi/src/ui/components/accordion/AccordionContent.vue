<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { AccordionContent as Primitive } from "reka-ui";

// Base UI transitions the height from its CSS variable. Here it is an animation of the state, which Reka UI waits for.
const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() =>
  cn(
    "overflow-hidden data-[state=closed]:animate-fd-accordion-up data-[state=open]:animate-fd-accordion-down",
    props.class,
  ),
);
</script>

<template>
  <Primitive :class="className"><slot /></Primitive>
</template>
