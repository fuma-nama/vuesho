<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useRemoveScroll } from "../../primitives/remove-scroll";

/** The other attributes reach the inner `<div>`, as in the source. */
defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<
    { enabled?: boolean; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
  >(),
  { enabled: false },
);

// This is `<RemoveScroll />` of the source, whose container is the root `<div>`.
useRemoveScroll(() => props.enabled);

const className = computed(() =>
  cn(
    "fixed inset-0 z-30 pr-(--removed-body-scroll-bar-size,0) backdrop-blur-md bg-fd-background/60 transition-opacity duration-300 ease-[ease]",
    !props.enabled && "pointer-events-none opacity-0",
    props.class,
  ),
);
</script>

<template>
  <div>
    <div :class="className" v-bind="$attrs">
      <slot />
    </div>
  </div>
</template>
