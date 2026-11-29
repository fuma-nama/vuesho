<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields } from "../../shared";

defineProps<{ binding: AsyncAPI.NatsOperationBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Queue" :value="binding.queue" />
  </Fields>
</template>
