<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { SelectLabel as Primitive } from "reka-ui";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn("py-1.5 pe-2 ps-6 text-sm font-semibold", props.class));
</script>

<template>
  <Primitive :class="className"><slot /></Primitive>
</template>
