<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.Ros2ServerBinding }>();
</script>

<template>
  <Fields>
    <CodeRow label="RMW Implementation" :value="binding.rmwImplementation" />
    <ValueRow label="Domain ID" :value="binding.domainId" />
  </Fields>
</template>
