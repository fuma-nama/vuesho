<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { AccordionHeader as Primitive, type AccordionHeaderProps } from "reka-ui";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ AccordionHeaderProps &
    /* @vue-ignore */ HTMLAttributes
>();
const className = computed(() => cn("not-prose flex text-fd-foreground font-medium", props.class));
</script>

<template>
  <Primitive :class="className"><slot /></Primitive>
</template>
