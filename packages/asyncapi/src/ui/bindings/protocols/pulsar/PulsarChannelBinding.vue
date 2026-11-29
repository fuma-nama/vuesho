<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.PulsarChannelBinding }>();

function formatPersistence(value?: string) {
  if (value === "persistent") return "Persistent";
  if (value === "non-persistent") return "Non-persistent";
  return value;
}
</script>

<template>
  <Fields>
    <CodeRow label="Namespace" :value="binding.namespace" />
    <CodeRow label="Persistence" :value="formatPersistence(binding.persistence)" />
    <ValueRow label="Compaction" :value="binding.compaction" />
    <ValueRow label="Geo Replication" :value="binding['geo-replication']" />
    <GroupRow v-if="binding.retention" label="Retention" title="Retention">
      <ValueRow label="Time" :value="binding.retention.time" />
      <ValueRow label="Size" :value="binding.retention.size" />
    </GroupRow>
    <ValueRow label="TTL" :value="binding.ttl" />
    <ValueRow label="Deduplication" :value="binding.deduplication" />
  </Fields>
</template>
