<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields, ValueRow } from "../../shared";

// `query` renders with the other parameters of the operation.
defineProps<{ binding: AsyncAPI.HttpOperationBinding }>();
</script>

<template>
  <Fields v-if="binding.method">
    <ValueRow label="HTTP Method" :value="binding.method" />
  </Fields>
</template>
