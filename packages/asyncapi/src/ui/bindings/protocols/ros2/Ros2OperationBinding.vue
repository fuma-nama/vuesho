<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.Ros2OperationBinding }>();

/** A duration of `-1` is infinite. */
function formatDuration(value?: number) {
  return value === -1 ? "infinite" : value;
}
</script>

<template>
  <Fields>
    <CodeRow label="Role" :value="binding.role" />
    <CodeRow label="Node" :value="binding.node" />
    <GroupRow v-if="binding.qosPolicies" label="QoS Policies">
      <CodeRow label="Reliability" :value="binding.qosPolicies.reliability" />
      <CodeRow label="History" :value="binding.qosPolicies.history" />
      <CodeRow label="Durability" :value="binding.qosPolicies.durability" />
      <CodeRow label="Liveliness" :value="binding.qosPolicies.liveliness" />
      <ValueRow label="Lifespan" :value="formatDuration(binding.qosPolicies.lifespan)" />
      <ValueRow label="Deadline" :value="formatDuration(binding.qosPolicies.deadline)" />
      <ValueRow label="Lease Duration" :value="formatDuration(binding.qosPolicies.leaseDuration)" />
    </GroupRow>
  </Fields>
</template>
