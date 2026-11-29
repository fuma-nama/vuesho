<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { AccordionItem as Primitive } from "reka-ui";
import { AnchorSection, useAnchorLink } from "@vuesho/api-docs/ui/auto-anchor";
import { useAccordionsContext } from "./context";

const props = defineProps<
  {
    value: string;
    disabled?: boolean;
    class?: HTMLAttributes["class"];
    /** Makes the accordion an anchor section. */
    anchorSegments?: string[];
  } & /* @vue-ignore */ HTMLAttributes
>();
const ctx = useAccordionsContext();
useAnchorLink(
  () => props.anchorSegments ?? false,
  () => ctx.open(props.value),
);
const className = computed(() => cn("scroll-m-20 border-b last:border-b-0", props.class));
</script>

<template>
  <AnchorSection v-if="anchorSegments" :segments="anchorSegments">
    <Primitive :value="value" :disabled="disabled" :class="className"><slot /></Primitive>
  </AnchorSection>
  <Primitive v-else :value="value" :disabled="disabled" :class="className"><slot /></Primitive>
</template>
