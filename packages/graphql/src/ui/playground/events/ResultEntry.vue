<script setup lang="ts">
import { computed } from "vue";
import { ArrowDownLeft, TriangleAlert } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { DataEntry, LogTime } from "@vuesho/api-docs/ui/components/playground/log";
import { ClientCodeBlock } from "../../components/codeblock";
import { ErrorList, getResponseErrors } from "../errors";

const props = defineProps<{ result: unknown; time: number }>();
const t = useTranslations({ note: "graphql playground" });
const errors = computed(() => getResponseErrors(props.result));
const failed = computed(() => errors.value.length > 0);
const iconClassName = computed(() =>
  cn("size-3.5 shrink-0", failed.value ? "text-amber-500" : "text-green-600 dark:text-green-400"),
);
const codeblock = { class: "my-0" };
const summaryClassName = computed(() =>
  cn(
    "min-w-0 flex-1 truncate",
    failed.value ? "text-amber-700 dark:text-amber-300" : "font-mono text-fd-muted-foreground",
  ),
);
</script>

<template>
  <DataEntry received>
    <component
      :is="failed ? TriangleAlert : ArrowDownLeft"
      role="img"
      :aria-label="failed ? t('Errors') : t('Result')"
      :class="iconClassName"
    />
    <span :class="summaryClassName">{{
      failed ? errors[0]!.message : JSON.stringify(result)
    }}</span>
    <span class="text-fd-muted-foreground"><LogTime :time="time" /></span>
    <template #details>
      <div class="flex flex-col gap-2 px-3 pb-3">
        <ErrorList v-if="failed" :errors="errors" class="rounded-lg" />
        <ClientCodeBlock
          lang="json"
          :code="JSON.stringify(result, null, 2)"
          :codeblock="codeblock"
        />
      </div>
    </template>
  </DataEntry>
</template>
