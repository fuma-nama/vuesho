<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields } from "../../shared";

defineProps<{ binding: AsyncAPI.KafkaServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Schema Registry URL" :value="binding.schemaRegistryUrl" />
    <CodeRow label="Schema Registry Vendor" :value="binding.schemaRegistryVendor" />
  </Fields>
</template>
