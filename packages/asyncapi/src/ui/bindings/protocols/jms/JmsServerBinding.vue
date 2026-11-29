<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.JmsServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Connection Factory" :value="binding.jmsConnectionFactory" />
    <CodeRow label="Client ID" :value="binding.clientID" />
    <ValueRow
      v-for="(property, index) in binding.properties"
      :key="index"
      :label="property.name ?? `Property ${index + 1}`"
      :value="property.value"
    />
  </Fields>
</template>
