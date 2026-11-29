<script setup lang="ts" generic="T extends LogEntryBase">
import { computed } from "vue";
import type { LogEntryBase } from "./types";

/** The entries of a live log, the latest at the bottom. The default slot renders an entry, keyed by its `id`. */
const props = defineProps<{ label: string; entries: T[] }>();
defineSlots<{ default?: (props: { entry: T }) => unknown }>();
// A reversed column keeps the scroll at the bottom as entries arrive, unless readers scroll up.
const reversed = computed(() => props.entries.toReversed());
</script>

<template>
  <div
    role="log"
    :aria-label="label"
    class="fd-scroll-container flex min-h-0 flex-1 flex-col-reverse overflow-y-auto py-1"
  >
    <template v-for="entry in reversed" :key="entry.id"><slot :entry="entry" /></template>
  </div>
</template>
