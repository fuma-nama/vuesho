<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { SelectValue as Value } from "reka-ui";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useSelectContext } from "./context";

// Like `<Select.Value />` of Base UI, it shows the label of the selected item of `items`, or the value without `items`,
// so the server renders it too, and `placeholder` without a value.
defineProps<{ placeholder?: string } & /* @vue-ignore */ HTMLAttributes>();
const { items, value } = useSelectContext();
const label = computed(() => {
  if (value.value == null) return;
  if (!items.value) return String(value.value);
  return items.value.find((item) => item.value === value.value)?.label;
});
</script>

<template>
  <Value :placeholder="placeholder">
    <RenderNode v-if="label !== undefined" :node="label" />
    <template v-else>{{ placeholder }}</template>
  </Value>
</template>
