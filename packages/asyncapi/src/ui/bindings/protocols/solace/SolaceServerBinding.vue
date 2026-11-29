<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields } from "../../shared";

defineProps<{ binding: AsyncAPI.SolaceServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Message VPN" :value="binding.msgVpn" />
    <CodeRow label="Client Name" :value="binding.clientName" />
  </Fields>
</template>
