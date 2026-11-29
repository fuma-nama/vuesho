<script setup lang="ts">
import { useSchemaContext } from "../schema";

defineProps<{ md: string }>();
const { Markdown } = useSchemaContext();
</script>

<template>
  <component :is="Markdown" v-if="Markdown" :md="md" />
  <template v-else>{{ md }}</template>
</template>
