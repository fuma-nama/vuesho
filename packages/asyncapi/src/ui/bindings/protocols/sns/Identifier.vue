<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, GroupRow, ValueRow } from "../../shared";

defineProps<{
  label: string;
  value: NonNullable<AsyncAPI.SnsOperationBinding["topic"]>;
}>();
</script>

<template>
  <GroupRow :label="label" :title="label">
    <CodeRow label="Name" :value="value.name" />
    <ValueRow label="ARN" :value="value.arn" />
    <ValueRow label="URL" :value="value.url" />
    <CodeRow label="Email" :value="value.email" />
    <CodeRow label="Phone" :value="value.phone" />
  </GroupRow>
</template>
