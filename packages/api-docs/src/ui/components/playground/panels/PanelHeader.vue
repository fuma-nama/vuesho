<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() =>
  cn("flex h-10 shrink-0 items-center gap-2.5 border-b ps-4 pe-1.5", props.class),
);
</script>

<template>
  <div :class="className"><slot /></div>
</template>
