<script setup lang="ts">
import { computed, type Component, type HTMLAttributes, type PropType } from "vue";
import { cn } from "cn";

/** An empty panel that tells what fills it. */
const props = defineProps({
  icon: { type: [Object, Function] as PropType<Component>, required: true },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const className = computed(() =>
  cn("flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center", props.class),
);
</script>

<template>
  <div :class="className">
    <div class="rounded-xl border bg-fd-secondary p-2.5 text-fd-muted-foreground">
      <component :is="icon" class="size-4" />
    </div>
    <p class="text-sm text-fd-muted-foreground"><slot /></p>
  </div>
</template>
