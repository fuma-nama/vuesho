<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, SchemaRow } from "../../shared";
import { formatPayloadFormatIndicator } from "./format";

defineProps<{ binding: AsyncAPI.MqttMessageBinding }>();
</script>

<template>
  <Fields>
    <CodeRow
      label="Payload Format Indicator"
      :value="formatPayloadFormatIndicator(binding.payloadFormatIndicator)"
    />
    <SchemaRow label="Correlation Data" name="correlationData" :value="binding.correlationData" />
    <CodeRow label="Content Type" :value="binding.contentType" />
    <SchemaRow
      v-if="typeof binding.responseTopic === 'object'"
      label="Response Topic"
      name="responseTopic"
      :value="binding.responseTopic"
    />
    <CodeRow v-else label="Response Topic" :value="binding.responseTopic" />
  </Fields>
</template>
