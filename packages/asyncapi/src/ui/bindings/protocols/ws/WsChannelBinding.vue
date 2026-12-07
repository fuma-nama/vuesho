<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.WsChannelBinding }>();
</script>

<template>
  <Fields v-if="binding.method && binding.method !== 'GET'">
    <ValueRow label="Method" :value="binding.method" />
  </Fields>
</template>
