<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.KafkaChannelBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Topic" :value="binding.topic" />
    <ValueRow label="Partitions" :value="binding.partitions" />
    <ValueRow label="Replicas" :value="binding.replicas" />
    <GroupRow
      v-if="binding.topicConfiguration"
      label="Topic Configuration"
      title="Kafka topic settings"
    >
      <ValueRow
        v-for="(value, key) in binding.topicConfiguration"
        :key="key"
        :label="String(key)"
        :value="value"
      />
    </GroupRow>
  </Fields>
</template>
