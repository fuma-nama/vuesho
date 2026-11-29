<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { SelectScrollUpButton as Primitive } from "reka-ui";
import { scrollArrowClassName, scrollArrowStyle } from "./scroll";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn(scrollArrowClassName, "top-0 bg-linear-to-b", props.class));
</script>

<template>
  <Primitive :class="className" :style="scrollArrowStyle"><slot /></Primitive>
</template>
