<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, SchemaRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.KafkaMessageBinding }>();
</script>

<template>
  <Fields>
    <SchemaRow label="Message Key" name="key" :value="binding.key" />
    <ValueRow label="Schema ID Location" :value="binding.schemaIdLocation" />
    <CodeRow label="Schema ID Payload Encoding" :value="binding.schemaIdPayloadEncoding" />
    <CodeRow label="Schema Lookup Strategy" :value="binding.schemaLookupStrategy" />
  </Fields>
</template>
