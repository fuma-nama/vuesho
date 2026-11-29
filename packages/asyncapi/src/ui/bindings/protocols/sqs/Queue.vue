<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, GroupRow, JsonRow, TagsRow, ValueRow } from "../../shared";

defineProps<{
  label: string;
  title: string;
  queue: NonNullable<AsyncAPI.SqsChannelBinding["queue"]>;
}>();
</script>

<template>
  <GroupRow :label="label" :title="title">
    <CodeRow label="Name" :value="queue.name" />
    <ValueRow label="FIFO Queue" :value="queue.fifoQueue" />
    <CodeRow label="Deduplication Scope" :value="queue.deduplicationScope" />
    <CodeRow label="FIFO Throughput Limit" :value="queue.fifoThroughputLimit" />
    <ValueRow label="Delivery Delay" :value="queue.deliveryDelay" />
    <ValueRow label="Receive Message Wait Time" :value="queue.receiveMessageWaitTime" />
    <ValueRow label="Visibility Timeout" :value="queue.visibilityTimeout" />
    <ValueRow label="Message Retention Period" :value="queue.messageRetentionPeriod" />
    <JsonRow label="Redrive Policy" :value="queue.redrivePolicy" />
    <JsonRow label="Policy" :value="queue.policy" />
    <TagsRow label="Tags" :value="queue.tags" />
  </GroupRow>
</template>
