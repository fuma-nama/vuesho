<script setup lang="ts">
import { computed, provide, shallowRef, type VNodeChild } from "vue";
import type { DateRange } from "../date-range-picker.client";
import { ChangelogTimelineKey, groupByMonth } from "./context";
import type { ChangelogEntryView } from ".";

const props = withDefaults(
  defineProps<{ entries: ChangelogEntryView[]; initialPageSize?: number }>(),
  { initialPageSize: 10 },
);
defineSlots<{ default?: () => VNodeChild }>();
const packages = shallowRef<string[]>([]);
const range = shallowRef<DateRange>({});
const query = shallowRef("");
const visible = shallowRef(props.initialPageSize);

const allPackages = computed(() => {
  const set = new Set<string>();
  for (const entry of props.entries) {
    for (const pkg of entry.packages) set.add(pkg.name);
  }
  return Array.from(set).sort();
});

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  const from = range.value.from && new Date(range.value.from);
  const to = (range.value.to && new Date(range.value.to)) || from;

  return props.entries.filter((entry) => {
    if (
      packages.value.length > 0 &&
      !entry.packages.some((pkg) => packages.value.includes(pkg.name))
    ) {
      return false;
    }

    if (from && entry.date < from) return false;
    if (to && entry.date > to) return false;

    if (q) {
      const hay =
        `${entry.title} ${entry.description ?? ""} ${entry.packages.map((p) => `${p.name}@${p.version}`).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
});

const grouped = computed(() => groupByMonth(filtered.value.slice(0, visible.value)));

provide(ChangelogTimelineKey, {
  allPackages,
  packages,
  setPackageFilters: (values) => (packages.value = values),
  range,
  setRange: (value) => (range.value = value),
  query,
  setQuery: (value) => (query.value = value),
  filtered,
  grouped,
  hasMore: computed(() => visible.value < filtered.value.length),
  loadMore() {
    visible.value += 10;
  },
});
</script>

<template>
  <slot />
</template>
