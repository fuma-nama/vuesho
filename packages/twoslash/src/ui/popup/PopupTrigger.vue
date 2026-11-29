<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { PopoverTrigger } from "reka-ui";
import { cn } from "cn";
import { usePopupContext } from "./context";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const ctx = usePopupContext();
const className = computed(() => cn("twoslash-hover", props.class));
</script>

<template>
  <PopoverTrigger as-child>
    <button
      :id="ctx.triggerId"
      :class="className"
      @pointerenter="ctx.handleOpen"
      @pointerleave="ctx.handleClose"
    >
      <slot />
    </button>
  </PopoverTrigger>
</template>
