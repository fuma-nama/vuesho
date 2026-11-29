<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, SchemaRow, ValueRow } from "../../shared";
import { formatQos } from "./format";

defineProps<{ binding: AsyncAPI.MqttOperationBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Quality of Service" :value="formatQos(binding.qos)" />
    <ValueRow label="Retain Flag" :value="binding.retain" />
    <SchemaRow
      label="Message Expiry Interval"
      name="messageExpiryInterval"
      :value="binding.messageExpiryInterval"
    />
  </Fields>
</template>
