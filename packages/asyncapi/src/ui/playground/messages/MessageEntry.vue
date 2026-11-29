<script setup lang="ts">
import { computed } from "vue";
import { ArrowDownLeft, ArrowUpRight } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { DataEntry, LogTime } from "@vuesho/api-docs/ui/components/playground/log";
import type { LogEntry } from "@vuesho/asyncapi/playground";
import { ClientCodeBlock } from "../../components/codeblock";
import { MessageName } from "../../components/message-name";
import { toHex } from "./binary";

const props = defineProps<{ entry: LogEntry }>();
const t = useTranslations({ note: "playground" });
const received = computed(() => props.entry.type === "received");
const iconClassName = computed(() =>
  cn(
    "size-3.5 shrink-0",
    received.value ? "text-green-600 dark:text-green-400" : "text-blue-600 dark:text-blue-400",
  ),
);
const details = computed((): [lang: string, code: string] | undefined => {
  const { data } = props.entry;
  if (data === undefined) return;
  try {
    return ["json", JSON.stringify(JSON.parse(data), null, 2)];
  } catch {
    return ["text", data];
  }
});
const codeblock = { class: "my-0" };
</script>

<template>
  <DataEntry :received="received" :disabled="entry.data === undefined">
    <component
      :is="received ? ArrowDownLeft : ArrowUpRight"
      role="img"
      :aria-label="received ? t('Received') : t('Sent')"
      :class="iconClassName"
    />
    <MessageName v-if="entry.message" :item="entry.message" class="shrink-0 font-medium" />
    <span class="min-w-0 flex-1 truncate font-mono text-fd-muted-foreground">{{
      entry.binary ? toHex(entry.binary) : entry.data
    }}</span>
    <span v-if="entry.binary" class="shrink-0 text-fd-muted-foreground">{{
      t("{length} bytes", { variables: { length: String(entry.binary.byteLength) } })
    }}</span>
    <span class="text-fd-muted-foreground">
      <LogTime :time="entry.time" />
    </span>
    <template v-if="details" #details>
      <div class="px-3 pb-3">
        <ClientCodeBlock :lang="details[0]" :code="details[1]" :codeblock="codeblock" />
      </div>
    </template>
  </DataEntry>
</template>
