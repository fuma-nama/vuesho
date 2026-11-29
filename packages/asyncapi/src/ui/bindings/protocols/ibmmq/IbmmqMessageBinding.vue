<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, Row, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.IbmmqMessageBinding }>();
</script>

<template>
  <Fields>
    <ValueRow label="Type" :value="binding.type" />
    <CodeRow label="Headers" :value="binding.headers" />
    <Row v-if="binding.description" label="Description">
      <template #value>
        <span class="text-sm">{{ binding.description }}</span>
      </template>
    </Row>
    <ValueRow label="Expiry" :value="binding.expiry" />
  </Fields>
</template>
