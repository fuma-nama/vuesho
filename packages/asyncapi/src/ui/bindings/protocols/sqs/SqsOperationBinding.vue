<script setup lang="ts">
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Fields } from "../../shared";
import Queue from "./Queue.vue";

defineProps<{ binding: AsyncAPI.SqsOperationBinding }>();
</script>

<template>
  <Fields>
    <Queue
      v-for="(queue, index) in binding.queues"
      :key="index"
      :label="`Queue ${index + 1}`"
      :title="queue.name ?? `Queue ${index + 1}`"
      :queue="queue"
    />
  </Fields>
</template>
