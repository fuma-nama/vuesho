<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields, SchemaRow } from "../../shared";

defineProps<{ binding: AsyncAPI.KafkaOperationBinding }>();
</script>

<template>
  <Fields>
    <SchemaRow label="Consumer Group" name="groupId" :value="binding.groupId" />
    <SchemaRow label="Client ID" name="clientId" :value="binding.clientId" />
  </Fields>
</template>
