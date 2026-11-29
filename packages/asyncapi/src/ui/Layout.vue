<script setup lang="ts">
import type { PropType, VNodeChild } from "vue";
import type { OperationItem } from "@vuesho/asyncapi";

defineProps({
  operations: { type: Array as PropType<OperationItem[]>, default: undefined },
});
defineSlots<{ operation: (props: { item: OperationItem }) => VNodeChild }>();
</script>

<template>
  <div class="flex flex-col gap-24 text-sm @container">
    <slot v-for="item in operations" name="operation" :item="item" />
  </div>
</template>
