<script setup lang="ts">
import { computed, type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { StatusEntry } from "@vuesho/api-docs/ui/components/playground/log";
import type { LogEntry, SubscriptionError } from "@vuesho/graphql/playground";
import ResultEntry from "./ResultEntry.vue";

// An entry doesn't change once added, so a busy subscription renders only the new one.
const props = defineProps({
  entry: { type: Object as PropType<LogEntry>, required: true },
});
const t = useTranslations({ note: "graphql playground" });
const status = computed(() => {
  const { entry } = props;
  let text: string;
  let detail: string | undefined;
  if (entry.type === "subscribed") {
    text = t("Subscribed");
    detail = entry.data as string;
  } else if (entry.type === "completed") {
    text = t("Completed");
  } else if (entry.type === "stopped") {
    text = t("Stopped");
  } else {
    text = t("Subscription failed");
    const error = entry.data as SubscriptionError;
    if (error.type === "timeout") {
      detail = t("The server did not acknowledge the connection.");
    } else if (error.type === "close") {
      detail = t("The connection closed with code {code}.", {
        variables: { code: String(error.code) },
      });
      if (error.reason) detail += ` ${error.reason}`;
    } else if (error.type === "network") {
      // A browser hides why a request fails.
      detail = `${error.message}\n${t("Check the URL, and whether the server accepts connections from this site.")}`;
    } else {
      detail = error.message;
    }
  }
  return { text, detail };
});
</script>

<template>
  <ResultEntry v-if="entry.type === 'next'" :result="entry.data" :time="entry.time" />
  <StatusEntry
    v-else
    :label="status.text"
    :detail="status.detail"
    :time="entry.time"
    :error="entry.type === 'error'"
    :wrap="entry.type === 'error'"
  />
</template>
