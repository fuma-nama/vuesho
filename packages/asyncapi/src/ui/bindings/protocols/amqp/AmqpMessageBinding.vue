<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields } from "../../shared";

defineProps<{ binding: AsyncAPI.AmqpMessageBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Content Encoding" :value="binding.contentEncoding" />
    <CodeRow label="Message Type" :value="binding.messageType" />
  </Fields>
</template>
