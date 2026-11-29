<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { SelectScrollDownButton as Primitive } from "reka-ui";
import { scrollArrowClassName, scrollArrowStyle } from "./scroll";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn(scrollArrowClassName, "bottom-0 bg-linear-to-t", props.class));
</script>

<template>
  <Primitive :class="className" :style="scrollArrowStyle"><slot /></Primitive>
</template>
