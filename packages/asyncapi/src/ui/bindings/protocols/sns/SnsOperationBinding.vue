<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, JsonRow, ValueRow } from "../../shared";
import Identifier from "./Identifier.vue";

defineProps<{ binding: AsyncAPI.SnsOperationBinding }>();
</script>

<template>
  <Fields>
    <Identifier v-if="binding.topic" label="Topic" :value="binding.topic" />
    <GroupRow
      v-for="(consumer, index) in binding.consumers"
      :key="index"
      :label="`Consumer ${index + 1}`"
      :title="consumer.displayName ?? `Consumer ${index + 1}`"
    >
      <CodeRow label="Protocol" :value="consumer.protocol" />
      <Identifier v-if="consumer.endpoint" label="Endpoint" :value="consumer.endpoint" />
      <ValueRow label="Raw Message Delivery" :value="consumer.rawMessageDelivery" />
      <JsonRow label="Filter Policy" :value="consumer.filterPolicy" />
      <CodeRow label="Filter Policy Scope" :value="consumer.filterPolicyScope" />
      <JsonRow label="Redrive Policy" :value="consumer.redrivePolicy" />
      <JsonRow label="Delivery Policy" :value="consumer.deliveryPolicy" />
    </GroupRow>
    <JsonRow label="Delivery Policy" :value="binding.deliveryPolicy" />
  </Fields>
</template>
