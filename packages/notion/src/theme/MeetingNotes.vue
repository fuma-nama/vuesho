<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionBlockOfType } from "@vuesho/notion/internal";
import { NotebookPen } from "../ui/icons";
import { NotionRichText } from "../ui/rich-text";
import { useDate } from "./context";

// `NotionMeetingNotes` of the UI, with the dates of the event as the server formatted them in the language of the page:
// the browser would format them in the language and the time zone of the reader, which hydration wouldn't match.
const props = defineProps({
  block: {
    type: Object as PropType<NotionBlockOfType<"meeting_notes" | "transcription">>,
    required: true,
  },
});
const value = computed(() =>
  props.block.type === "meeting_notes" ? props.block.meeting_notes : props.block.transcription,
);
const status = computed(() => value.value.status?.replaceAll("_", " "));
const event = computed(() => value.value.calendar_event);
const formatDate = useDate();
const statusClass =
  "mt-2 inline-block rounded-full bg-fd-muted px-2 py-0.5 text-xs text-fd-muted-foreground";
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
        <time :datetime="event.start_time">{{ formatDate(event.start_time) }}</time>
        <span aria-hidden="true"> – </span>
        <time :datetime="event.end_time">{{ formatDate(event.end_time) }}</time>
      </p>
    </header>
    <slot />
  </section>
</template>
