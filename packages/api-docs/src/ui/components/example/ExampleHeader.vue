<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import ExampleCopy from "./ExampleCopy.vue";

/**
 * Looks like the title bar of a code block, for example cards with more under their header row than a title bar holds.
 * `title` and `description` are also slots of the same name, for content other than text.
 */
const props = defineProps<{
  title?: string;
  description?: string;
  copy?: string;
  /** The class of the first row. */
  class?: HTMLAttributes["class"];
}>();
const className = computed(() =>
  cn("flex h-[calc(--spacing(10)-1px)] items-center text-[0.8125rem] font-medium", props.class),
);
</script>

<template>
  <div class="shrink-0 border-b ps-4 pe-2 text-fd-muted-foreground">
    <div :class="className">
      <span v-if="title || $slots.title" class="me-auto truncate text-fd-foreground">
        <slot name="title">{{ title }}</slot>
      </span>
      <slot />
      <ExampleCopy v-if="copy" :text="copy" />
    </div>
    <slot name="description">{{ description }}</slot>
  </div>
</template>
