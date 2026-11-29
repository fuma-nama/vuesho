<script setup lang="ts">
import { useComponents } from "@vuesho/asyncapi/client";

defineProps<{ md: string }>();
const { Markdown: Comp } = useComponents();
</script>

<template>
  <component :is="Comp" :md="md" />
</template>
