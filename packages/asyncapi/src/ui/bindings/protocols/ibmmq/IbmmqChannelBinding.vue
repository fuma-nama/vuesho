<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { CodeRow, Fields, GroupRow, ValueRow } from "../../shared";

defineProps<{ binding: AsyncAPI.IbmmqChannelBinding }>();
</script>

<template>
  <Fields>
    <ValueRow label="Destination Type" :value="binding.destinationType" />
    <GroupRow v-if="binding.queue" label="Queue" title="Queue">
      <CodeRow label="Object Name" :value="binding.queue.objectName" />
      <ValueRow label="Partitioned" :value="binding.queue.isPartitioned" />
      <ValueRow label="Exclusive" :value="binding.queue.exclusive" />
    </GroupRow>
    <GroupRow v-if="binding.topic" label="Topic" title="Topic">
      <CodeRow label="Topic String" :value="binding.topic.string" />
      <CodeRow label="Object Name" :value="binding.topic.objectName" />
      <ValueRow label="Durable Permitted" :value="binding.topic.durablePermitted" />
      <ValueRow label="Last Message Retained" :value="binding.topic.lastMsgRetained" />
    </GroupRow>
    <ValueRow label="Max Message Length" :value="binding.maxMsgLength" />
  </Fields>
</template>
