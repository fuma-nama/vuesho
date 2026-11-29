<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { StatusEntry } from "@vuesho/api-docs/ui/components/playground/log";
import type { LogEntry } from "@vuesho/asyncapi/playground";
import MessageEntry from "./MessageEntry.vue";

/** An entry doesn't change once added, so a busy channel renders only the new one. */
const props = defineProps<{ entry: LogEntry }>();
const t = useTranslations({ note: "playground" });
const status = computed(() => {
  const { entry } = props;
  if (entry.type === "opened") return { text: t("Connected"), detail: entry.data };
  if (entry.type === "closed")
    return { text: t("Disconnected"), detail: `${entry.code ?? ""} ${entry.data ?? ""}`.trim() };
  // Browsers hide why a connection fails.
  return {
    text: t("Connection error"),
    detail:
      entry.data ?? t("Check the URL, and whether the server accepts connections from this site."),
  };
});
</script>

<template>
  <MessageEntry v-if="entry.type === 'received' || entry.type === 'sent'" :entry="entry" />
  <StatusEntry
    v-else
    :label="status.text"
    :detail="status.detail"
    :time="entry.time"
    :error="entry.type === 'error'"
  />
</template>
