<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.AmqpOperationBinding }>();

function formatAmqpDeliveryMode(value?: number) {
  if (value === 1) return "Non-persistent (1)";
  if (value === 2) return "Persistent (2)";
  return value?.toString();
}
</script>

<template>
  <Fields>
    <ValueRow label="Message TTL" :value="binding.expiration" />
    <CodeRow label="User ID" :value="binding.userId" />
    <ValueRow label="CC" :value="binding.cc" />
    <ValueRow label="BCC" :value="binding.bcc" />
    <ValueRow label="Priority" :value="binding.priority" />
    <CodeRow label="Delivery Mode" :value="formatAmqpDeliveryMode(binding.deliveryMode)" />
    <ValueRow label="Mandatory" :value="binding.mandatory" />
    <ValueRow label="Timestamp" :value="binding.timestamp" />
    <ValueRow label="Acknowledgement" :value="binding.ack" />
  </Fields>
</template>
