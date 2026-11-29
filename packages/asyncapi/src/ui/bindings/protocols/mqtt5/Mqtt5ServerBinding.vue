<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields, SchemaRow } from "../../shared";

defineProps<{ binding: AsyncAPI.Mqtt5ServerBinding }>();
</script>

<template>
  <Fields>
    <SchemaRow
      label="Session Expiry Interval"
      name="sessionExpiryInterval"
      :value="binding.sessionExpiryInterval"
    />
  </Fields>
</template>
