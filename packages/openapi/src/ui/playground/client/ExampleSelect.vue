<script setup lang="ts">
import { computed } from "vue";
import { RequestExampleSelect } from "@vuesho/api-docs/ui/components/playground/panels";
import { useExampleRequests } from "@vuesho/openapi/client";

const { items, selected, select } = useExampleRequests();
const options = computed(() => items.value.map((item) => ({ value: item.id, label: item.name })));
</script>

<template>
  <RequestExampleSelect :items="options" :value="selected ?? null" @update:value="select" />
</template>
