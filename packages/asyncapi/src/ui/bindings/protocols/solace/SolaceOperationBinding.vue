<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, SchemaRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.SolaceOperationBinding }>();

function formatDeliveryMode(value?: string) {
  if (value === "direct") return "Direct";
  if (value === "persistent") return "Persistent";
  return value;
}
</script>

<template>
  <Fields>
    <GroupRow
      v-for="({ destinationType, deliveryMode, queue, topic }, index) in binding.destinations"
      :key="index"
      :label="`Destination ${index + 1}`"
      :title="queue?.name ?? topic?.topicSubscriptions?.[0] ?? `Destination ${index + 1}`"
    >
      <CodeRow label="Destination Type" :value="destinationType" />
      <CodeRow label="Delivery Mode" :value="formatDeliveryMode(deliveryMode)" />
      <CodeRow label="Queue Name" :value="queue?.name" />
      <ValueRow label="Topic Subscriptions" :value="queue?.topicSubscriptions" />
      <CodeRow label="Access Type" :value="queue?.accessType" />
      <ValueRow label="Max Message Spool Size" :value="queue?.maxMsgSpoolSize" />
      <ValueRow label="Max TTL" :value="queue?.maxTtl" />
      <ValueRow label="Topic Subscriptions" :value="topic?.topicSubscriptions" />
    </GroupRow>
    <SchemaRow label="Time to Live" name="timeToLive" :value="binding.timeToLive" />
    <SchemaRow label="Priority" name="priority" :value="binding.priority" />
    <ValueRow label="DMQ Eligible" :value="binding.dmqEligible" />
  </Fields>
</template>
