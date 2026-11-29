<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields } from "../../shared";

defineProps<{ binding: AsyncAPI.PulsarServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="Tenant" :value="binding.tenant" />
  </Fields>
</template>
