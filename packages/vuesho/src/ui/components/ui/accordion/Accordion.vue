<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { AccordionRoot as Root, type AccordionRootProps } from "reka-ui";
import { cn } from "cn";

// The template sets `collapsible`, because an open item of Base UI can always be closed. `as` is that of Reka UI, which
// `motion-v` also adds to `HTMLAttributes` by augmenting Vue's types.
const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ AccordionRootProps &
    /* @vue-ignore */ Omit<HTMLAttributes, "as">
>();
const className = computed(() =>
  cn("divide-y divide-fd-border overflow-hidden rounded-lg border bg-fd-card", props.class),
);
</script>

<template>
  <Root collapsible :class="className">
    <slot />
  </Root>
</template>
