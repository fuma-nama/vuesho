<script setup lang="ts">
import type { PropType, VNodeChild } from "vue";
import type { OperationItem, WebhookItem } from "@vuesho/openapi";

defineProps({
  operations: { type: Array as PropType<OperationItem[]>, default: undefined },
  webhooks: { type: Array as PropType<WebhookItem[]>, default: undefined },
});
defineSlots<{
  operation: (props: { item: OperationItem }) => VNodeChild;
  webhook: (props: { item: WebhookItem }) => VNodeChild;
}>();
</script>

<template>
  <div class="flex flex-col gap-24 text-sm @container">
    <slot v-for="item in operations" name="operation" :item="item" />
    <slot v-for="item in webhooks" name="webhook" :item="item" />
  </div>
</template>
