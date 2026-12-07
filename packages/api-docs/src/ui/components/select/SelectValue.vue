<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { SelectValue as Value } from "reka-ui";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useSelectContext } from "./context";

/** Shows the label of the selected item of `items`, or the value without `items`, on the server too. */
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
