<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.AmqpChannelBinding }>();

function formatAmqpIs(value?: string) {
  if (value === "queue") return "Queue";
  if (value === "routingKey") return "Routing Key";
  return value;
}
</script>

<template>
  <Fields>
    <CodeRow label="Binding Target" :value="formatAmqpIs(binding.is)" />
    <GroupRow v-if="binding.exchange" label="Exchange" title="Exchange">
      <CodeRow label="Name" :value="binding.exchange.name" />
      <ValueRow label="Type" :value="binding.exchange.type" />
      <ValueRow label="Durable" :value="binding.exchange.durable" />
      <ValueRow label="Auto Delete" :value="binding.exchange.autoDelete" />
      <CodeRow label="Virtual Host" :value="binding.exchange.vhost" />
    </GroupRow>
    <GroupRow v-if="binding.queue" label="Queue" title="Queue">
      <CodeRow label="Name" :value="binding.queue.name" />
      <ValueRow label="Durable" :value="binding.queue.durable" />
      <ValueRow label="Exclusive" :value="binding.queue.exclusive" />
      <ValueRow label="Auto Delete" :value="binding.queue.autoDelete" />
      <CodeRow label="Virtual Host" :value="binding.queue.vhost" />
    </GroupRow>
  </Fields>
</template>
