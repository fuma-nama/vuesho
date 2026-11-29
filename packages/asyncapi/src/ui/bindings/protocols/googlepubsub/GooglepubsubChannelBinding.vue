<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, TagsRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.GooglepubsubChannelBinding }>();
</script>

<template>
  <Fields>
    <TagsRow label="Labels" :value="binding.labels" />
    <CodeRow label="Message Retention" :value="binding.messageRetentionDuration" />
    <ValueRow
      label="Storage Policy"
      :value="binding.messageStoragePolicy?.allowedPersistenceRegions"
    />
    <GroupRow v-if="binding.schemaSettings" label="Schema Settings" title="Schema">
      <CodeRow label="Name" :value="binding.schemaSettings.name" />
      <CodeRow label="Encoding" :value="binding.schemaSettings.encoding" />
      <CodeRow label="First Revision ID" :value="binding.schemaSettings.firstRevisionId" />
      <CodeRow label="Last Revision ID" :value="binding.schemaSettings.lastRevisionId" />
    </GroupRow>
  </Fields>
</template>
