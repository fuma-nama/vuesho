<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { AccordionHeader as Primitive, type AccordionHeaderProps } from "reka-ui";

// `as` is that of Reka UI, which `motion-v` also adds to `HTMLAttributes` by augmenting Vue's types.
const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ AccordionHeaderProps &
    /* @vue-ignore */ Omit<HTMLAttributes, "as">
>();
const className = computed(() => cn("not-prose flex text-fd-foreground font-medium", props.class));
</script>

<template>
  <Primitive :class="className"><slot /></Primitive>
</template>
