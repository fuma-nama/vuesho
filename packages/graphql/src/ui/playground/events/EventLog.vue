<script setup lang="ts">
import type { PropType } from "vue";
import { Radio, Trash2 } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  iconButtonClassName,
  PanelHeader,
  Placeholder,
} from "@vuesho/api-docs/ui/components/playground/panels";
import { LogList } from "@vuesho/api-docs/ui/components/playground/log";
import type { Playground } from "@vuesho/graphql/playground";
import Entry from "./Entry.vue";

/** The events of the subscription, the latest at the bottom. */
const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
});
const t = useTranslations({ note: "graphql playground" });
const { log } = props.playground;
const clearClassName = cn(iconButtonClassName, "disabled:opacity-40");
</script>

<template>
  <PanelHeader>
    <h3 class="me-auto text-[0.8125rem] font-medium">{{ t("Events") }}</h3>
    <button
      type="button"
      :aria-label="t('Clear')"
      :title="t('Clear')"
      :disabled="log.length === 0"
      :class="clearClassName"
      @click="playground.clearLog"
    >
      <Trash2 />
    </button>
  </PanelHeader>
  <LogList v-if="log.length > 0" :label="t('Events')" :entries="log">
    <template #default="{ entry }"><Entry :entry="entry" /></template>
  </LogList>
  <Placeholder v-else :icon="Radio">{{ t("Waiting for events.") }}</Placeholder>
</template>
