<script setup lang="ts">
import { useComponents } from "@vuesho/graphql/client";

defineProps<{ md: string }>();
const { Markdown: Comp } = useComponents();
</script>

<template>
  <component :is="Comp" :md="md" />
</template>
