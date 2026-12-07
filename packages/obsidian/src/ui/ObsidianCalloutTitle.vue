<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";

const props = defineProps<{ class?: string } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn("font-medium prose-no-margin empty:hidden", props.class));
</script>

<template>
  <div :class="className"><slot /></div>
</template>
