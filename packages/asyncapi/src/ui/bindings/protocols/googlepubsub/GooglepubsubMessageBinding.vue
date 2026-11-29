<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, TagsRow } from "../../shared";

defineProps<{ binding: AsyncAPI.GooglepubsubMessageBinding }>();
</script>

<template>
  <Fields>
    <TagsRow label="Attributes" :value="binding.attributes" />
    <CodeRow label="Ordering Key" :value="binding.orderingKey" />
    <CodeRow label="Schema" :value="binding.schema?.name" />
  </Fields>
</template>
