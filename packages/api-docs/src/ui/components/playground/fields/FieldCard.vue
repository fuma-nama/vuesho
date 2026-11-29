<script setup lang="ts">
import type { PropType } from "vue";
import FieldMarkdown from "./FieldMarkdown.vue";
import { typeLabel, type Schema } from "./shared";

/** The card of a field: its description and constraints. */
defineProps({
  name: { type: String, required: true },
  field: { type: [Object, Boolean] as PropType<Schema>, required: true },
  description: { type: String, default: undefined },
  constraints: { type: Array as PropType<[label: string, value: string][]>, required: true },
});
</script>

<template>
  <p class="flex items-baseline gap-3">
    <span class="truncate font-mono text-[0.8125rem] font-medium">{{ name }}</span>
    <span class="ms-auto shrink-0 font-mono text-xs text-fd-muted-foreground">
      {{ typeLabel(field) }}
    </span>
  </p>
  <div
    v-if="description"
    class="mt-1.5 text-xs leading-relaxed text-fd-muted-foreground prose-no-margin [&_a]:underline [&_code]:font-mono"
  >
    <FieldMarkdown :md="description" />
  </div>
  <dl
    v-if="constraints.length > 0"
    class="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t pt-2.5 text-xs"
  >
    <template v-for="[label, value] in constraints" :key="label">
      <dt class="text-fd-muted-foreground">{{ label }}</dt>
      <dd class="truncate font-mono" :title="value">{{ value }}</dd>
    </template>
  </dl>
</template>
