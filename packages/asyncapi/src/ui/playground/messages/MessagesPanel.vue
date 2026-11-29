<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { Radio, Trash2 } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { LogList } from "@vuesho/api-docs/ui/components/playground/log";
import {
  iconButtonClassName,
  PanelHeader,
  panelTopCodeBlock,
  Placeholder,
} from "@vuesho/api-docs/ui/components/playground/panels";
import type { Playground } from "@vuesho/asyncapi/playground";
import { ClientCodeBlock } from "../../components/codeblock";
import Composer from "./Composer.vue";
import Entry from "./Entry.vue";

/** The URL to connect to, then the messages of the session, with the latest above the composer. */
const props = defineProps<{ playground: Playground; class?: HTMLAttributes["class"] }>();
const t = useTranslations({ note: "playground" });
const { url, log, status, send } = props.playground;
const className = computed(() => cn("flex min-h-0 flex-col", props.class));
const clearClassName = cn(iconButtonClassName, "disabled:opacity-40");
// One line as tall as a row of fields, whose changes of width don't toggle a scrollbar.
const codeblock = computed(() => ({
  ...panelTopCodeBlock,
  title: t("Connection URL"),
  viewportProps: { class: "flex h-10 items-center py-0 [scrollbar-width:none]" },
}));
</script>

<template>
  <section :class="className">
    <ClientCodeBlock v-if="url" lang="text" :code="url" :codeblock="codeblock" />
    <PanelHeader>
      <h3 class="me-auto text-[0.8125rem] font-medium">{{ t("Messages") }}</h3>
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
    <div class="flex min-h-0 flex-1 flex-col">
      <LogList v-if="log.length > 0" :label="t('Messages')" :entries="log">
        <template #default="{ entry }">
          <Entry :entry="entry" />
        </template>
      </LogList>
      <Placeholder v-else :icon="Radio" class="min-h-40">
        {{ status === "open" ? t("Waiting for messages.") : t("Connect to see messages.") }}
      </Placeholder>
      <Composer :open="status === 'open'" :send="send" />
    </div>
  </section>
</template>
