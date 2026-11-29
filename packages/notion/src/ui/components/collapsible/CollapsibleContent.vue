<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { CollapsibleContent as Panel } from "reka-ui";
import { cn } from "cn";

// The transitions of the panel of Base UI become the animations of the collapsible of Reka UI, by its `data-state`.
const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() =>
  cn(
    "overflow-hidden [&[hidden]:not([hidden='until-found'])]:hidden data-[state=closed]:animate-fd-collapsible-up data-[state=open]:animate-fd-collapsible-down",
    props.class,
  ),
);
</script>

<template>
  <Panel :class="className">
    <slot />
  </Panel>
</template>
