<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, SchemaRow, ValueRow } from "../../shared";
import { formatQos } from "./format";

defineProps<{ binding: AsyncAPI.MqttServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Client ID" :value="binding.clientId" />
    <ValueRow label="Clean Session" :value="binding.cleanSession" />
    <ValueRow label="Keep Alive" :value="binding.keepAlive" />
    <SchemaRow
      label="Session Expiry Interval"
      name="sessionExpiryInterval"
      :value="binding.sessionExpiryInterval"
    />
    <SchemaRow
      label="Maximum Packet Size"
      name="maximumPacketSize"
      :value="binding.maximumPacketSize"
    />
    <GroupRow v-if="binding.lastWill" label="Last Will">
      <CodeRow label="Topic" :value="binding.lastWill.topic" />
      <CodeRow label="Quality of Service" :value="formatQos(binding.lastWill.qos)" />
      <CodeRow label="Message" :value="binding.lastWill.message" />
      <ValueRow label="Retain" :value="binding.lastWill.retain" />
    </GroupRow>
  </Fields>
</template>
