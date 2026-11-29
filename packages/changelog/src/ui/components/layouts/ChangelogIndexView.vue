<script setup lang="ts">
import { computed, h, type VNodeChild } from "vue";
import ChangelogMarkdown from "./ChangelogMarkdown.vue";
import type { ChangelogEntry } from "../../../types";
import {
  ChangelogContent,
  ChangelogFilterPanel,
  ChangelogTimelineProvider,
  type ChangelogEntryView,
} from "../timeline.client";

/** The entries on a timeline, with filters by package, date and text. */
const props = withDefaults(
  defineProps<{
    entries: ChangelogEntry[];
    /** How many entries to show before "Load more". */
    pageSize?: number;
  }>(),
  { pageSize: 10 },
);
const slots = defineSlots<{
  heading?: () => VNodeChild;
  description?: () => VNodeChild;
  /** The content of an entry, which replaces its `content`. */
  body?: (props: { entry: ChangelogEntry }) => VNodeChild;
}>();
const views = computed(() => {
  const views: ChangelogEntryView[] = [];
  for (const entry of props.entries) {
    views.push({
      url: entry.url ?? entry.id,
      title: entry.title,
      description: entry.description,
      date: new Date(entry.date),
      packages: entry.versions ?? [],
      body: () =>
        slots.body
          ? slots.body({ entry })
          : entry.content && h(ChangelogMarkdown, { content: entry.content }),
    });
  }
  return views;
});
</script>

<template>
  <ChangelogTimelineProvider :entries="views" :initial-page-size="pageSize">
    <div
      class="flex flex-col gap-4 border-y bg-fd-card px-4 py-3.5 text-fd-card-foreground shadow-inner max-sm:-mx-4 sm:rounded-xl sm:border"
    >
      <h1 class="text-2xl font-semibold">
        <slot name="heading">Changelog</slot>
      </h1>
      <p class="text-fd-muted-foreground empty:hidden">
        <slot name="description">Release notes for packages.</slot>
      </p>
      <ChangelogFilterPanel />
    </div>
    <ChangelogContent />
  </ChangelogTimelineProvider>
</template>
