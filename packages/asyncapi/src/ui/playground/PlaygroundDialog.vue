<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { X } from "../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { DialogClose, DialogTitle } from "reka-ui";
import { StfProvider } from "@vuesho/stf";
import { iconButtonClassName, ViewSwitch } from "@vuesho/api-docs/ui/components/playground/panels";
import { SchemaProvider } from "@vuesho/api-docs/ui/components/playground/schema";
import { useAsyncAPI, useOperation } from "@vuesho/asyncapi/client";
import type { Playground } from "@vuesho/asyncapi/playground";
import { DirectionBadge } from "../components/direction";
import { Markdown } from "../components/markdown";
import { ConnectionPanel, useConnectionInputs } from "./connection";
import { MessagesPanel } from "./messages";
import UrlBar from "./UrlBar.vue";

/** It renders again with every entry of the log, which only the panel of messages reads. */
const props = defineProps<{ playground: Playground }>();
const t = useTranslations({ note: "playground" });
const asyncapi = useAsyncAPI();
const operation = useOperation();
const inputs = useConnectionInputs();
const { status, log } = props.playground;
const hasInputs = computed(
  () =>
    inputs.value.auth.length > 0 ||
    inputs.value.parameters.length > 0 ||
    inputs.value.query.length > 0,
);
// Reopened while connected, the messages matter.
const selectedView = shallowRef(
  hasInputs.value && status.value === "closed" ? "connection" : "messages",
);
const view = computed(() => (hasInputs.value ? selectedView.value : "messages"));
const views = computed(() => [
  { value: "connection", label: t("Connection") },
  { value: "messages", label: t("Messages") },
]);
const activity = computed(() => log.value.at(-1)?.id);
const closeClassName = cn(iconButtonClassName, "ms-auto");
const gridClassName = computed(() =>
  cn(
    "mx-3 mb-3 grid min-h-0 flex-1 overflow-hidden rounded-xl border bg-fd-card sm:mx-4 sm:mb-4",
    hasInputs.value && "md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]",
  ),
);
const connectionClassName = computed(() => cn(view.value !== "connection" && "max-md:hidden"));
const messagesClassName = computed(() =>
  cn(hasInputs.value && "md:border-s", view.value !== "messages" && "max-md:hidden"),
);

// One form, so Enter in any input connects.
function onSubmit(e: Event) {
  e.preventDefault();
  if (status.value !== "closed") return props.playground.disconnect();
  props.playground.connect();
  selectedView.value = "messages";
}
</script>

<template>
  <StfProvider :value="playground.stf">
    <SchemaProvider
      :doc-root="asyncapi.doc.dereferenced as never"
      :read-only="false"
      write-only
      :Markdown="Markdown"
    >
      <div class="flex min-h-0 flex-1 flex-col">
        <div class="flex h-12 shrink-0 items-center gap-2 ps-4 pe-2 sm:ps-5">
          <DialogTitle class="truncate text-sm font-medium">{{ operation.title }}</DialogTitle>
          <DirectionBadge :action="operation.action" />
          <DialogClose as-child>
            <button :aria-label="t('Close')" :class="closeClassName">
              <X />
            </button>
          </DialogClose>
        </div>
        <form novalidate class="contents" @submit="onSubmit">
          <UrlBar :status="status" :activity="activity" />
          <ViewSwitch
            v-if="hasInputs"
            :value="view"
            :items="views"
            @update:value="(value) => (selectedView = value)"
          />
          <div :class="gridClassName">
            <ConnectionPanel
              v-if="hasInputs"
              :disabled="status !== 'closed'"
              :transport="playground.transport.value"
              :class="connectionClassName"
            />
            <MessagesPanel :playground="playground" :class="messagesClassName" />
          </div>
        </form>
      </div>
    </SchemaProvider>
  </StfProvider>
</template>
