<script setup lang="ts">
import type { Component, PropType } from "vue";
import { Segmented, SegmentedList } from "../../segmented";

/** Switches the panels of a playground on small screens. */
defineProps({
  value: { type: String, required: true },
  items: {
    type: Array as PropType<{ value: string; label: string | Component }[]>,
    required: true,
  },
});
const emit = defineEmits<{ "update:value": [value: string] }>();
</script>

<template>
  <Segmented
    :model-value="value"
    class="shrink-0 px-3 pb-3 md:hidden"
    @update:model-value="(next) => emit('update:value', String(next))"
  >
    <SegmentedList class="*:flex-1 *:justify-center" :items="items" />
  </Segmented>
</template>
