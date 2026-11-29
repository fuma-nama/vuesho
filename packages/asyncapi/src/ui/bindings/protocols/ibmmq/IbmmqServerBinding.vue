<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.IbmmqServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Group ID" :value="binding.groupId" />
    <CodeRow label="CCDT Queue Manager Name" :value="binding.ccdtQueueManagerName" />
    <CodeRow label="Cipher Spec" :value="binding.cipherSpec" />
    <ValueRow label="Multi Endpoint Server" :value="binding.multiEndpointServer" />
    <ValueRow label="Heartbeat Interval" :value="binding.heartBeatInterval" />
  </Fields>
</template>
