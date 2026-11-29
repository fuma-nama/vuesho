<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields, SchemaRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.HttpMessageBinding }>();
</script>

<template>
  <Fields>
    <SchemaRow label="Headers" name="headers" :value="binding.headers" />
    <ValueRow label="Status Code" :value="binding.statusCode" />
  </Fields>
</template>
