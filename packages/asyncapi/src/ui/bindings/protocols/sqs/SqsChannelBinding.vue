<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields } from "../../shared";
import Queue from "./Queue.vue";

defineProps<{ binding: AsyncAPI.SqsChannelBinding }>();
</script>

<template>
  <Fields>
    <Queue v-if="binding.queue" label="Queue" title="Queue" :queue="binding.queue" />
    <Queue
      v-if="binding.deadLetterQueue"
      label="Dead Letter Queue"
      title="Dead Letter Queue"
      :queue="binding.deadLetterQueue"
    />
  </Fields>
</template>
