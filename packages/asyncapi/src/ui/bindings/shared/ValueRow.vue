<script setup lang="ts">
import { computed } from "vue";
import { formatValue } from "./format";
import Row from "./Row.vue";

/** A row of a value, like a number or a list, hidden when it has nothing to show. */
const props = defineProps<{ label: string; value: unknown }>();
const text = computed(() => formatValue(props.value));
const booleanClassName = computed(
  () =>
    `inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-medium ${
      props.value
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        : "border-fd-border bg-fd-muted text-fd-muted-foreground"
    }`,
);
</script>

<template>
  <Row v-if="text" :label="label">
    <template #value>
      <code
        v-if="typeof value === 'string' || typeof value === 'number'"
        class="text-xs break-all"
        >{{ text }}</code
      >
      <span v-else-if="typeof value === 'boolean'" :class="booleanClassName">{{ text }}</span>
      <span v-else class="text-sm">{{ text }}</span>
    </template>
  </Row>
</template>
