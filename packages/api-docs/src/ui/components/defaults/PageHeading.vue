<script setup lang="ts">
import { computed } from "vue";
import { Heading } from "vuesho/ui/components/heading";

const props = defineProps<{ id: string; depth: number }>();
const as = computed(() => `h${props.depth}` as "h1");
</script>

<template>
  <Heading :id="id" :as="as"><slot /></Heading>
</template>
