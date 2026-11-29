<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, JsonRow, TagsRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.SnsChannelBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Name" :value="binding.name" />
    <GroupRow v-if="binding.ordering" label="Ordering" title="FIFO Settings">
      <ValueRow label="Type" :value="binding.ordering.type" />
      <ValueRow
        label="Content-Based Deduplication"
        :value="binding.ordering.contentBasedDeduplication"
      />
    </GroupRow>
    <JsonRow label="Policy" :value="binding.policy" />
    <TagsRow label="Tags" :value="binding.tags" />
  </Fields>
</template>
