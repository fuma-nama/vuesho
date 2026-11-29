<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionBlockOfType } from "../../blocks";
import { NotebookPen } from "../../icons";
import { NotionRichText } from "../../rich-text";

type MeetingNotes = NotionBlockOfType<"meeting_notes">["meeting_notes"];

/**
 * It also renders `transcription` blocks, which have the same shape. The title is deliberately not a heading element:
 * meeting notes are indexed as content, not as headings, so a heading would add entries that the table of contents
 * never lists.
 */
const props = defineProps({
  value: { type: Object as PropType<MeetingNotes>, required: true },
});
const status = computed(() => props.value.status?.replaceAll("_", " "));
const event = computed(() => props.value.calendar_event);
const statusClass =
  "mt-2 inline-block rounded-full bg-fd-muted px-2 py-0.5 text-xs text-fd-muted-foreground";

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
    date,
  );
}
</script>

<template>
  <section
    class="my-5 rounded-xl border border-fd-border bg-fd-card p-4 text-fd-card-foreground"
    data-notion-block="meeting-notes"
  >
    <header class="mb-4 border-b border-fd-border pb-3">
      <div class="flex items-center gap-2.5">
        <NotebookPen aria-hidden="true" class="size-5 shrink-0 text-fd-muted-foreground" />
        <p class="m-0 text-xl font-semibold text-balance" data-notion-meeting-title="">
          <NotionRichText v-if="value.title && value.title.length > 0" :value="value.title" />
          <template v-else>Meeting notes</template>
        </p>
      </div>
      <span v-if="status" :class="statusClass" data-notion-meeting-status="">{{ status }}</span>
      <p v-if="event" class="mt-1.5 mb-0 text-sm text-fd-muted-foreground">
        <time :datetime="event.start_time">{{ formatDateTime(event.start_time) }}</time>
        <span aria-hidden="true"> – </span>
        <time :datetime="event.end_time">{{ formatDateTime(event.end_time) }}</time>
      </p>
    </header>
    <slot />
  </section>
</template>
