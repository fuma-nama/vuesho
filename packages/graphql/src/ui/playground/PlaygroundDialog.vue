<script setup lang="ts">
import { computed, shallowRef, type PropType } from "vue";
import { X } from "../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { DialogClose, DialogTitle } from "reka-ui";
import { StfProvider } from "@vuesho/stf";
import {
  iconButtonClassName,
  RequestExampleSelect,
  ViewSwitch,
} from "@vuesho/api-docs/ui/components/playground/panels";
import { SchemaProvider } from "@vuesho/api-docs/ui/components/playground/schema";
import { useOperation, useRenderContext } from "@vuesho/graphql/client";
import type { Playground } from "@vuesho/graphql/playground";
import { KindLabel } from "../components/badge";
import { Markdown } from "../components/markdown";
import EndpointBar from "./EndpointBar.vue";
import { RequestPanel } from "./request-panel";
import { ResponsePanel } from "./response-panel";

const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
});
const t = useTranslations({ note: "graphql playground" });
const operation = useOperation();
const { fetcher } = useRenderContext().playground ?? {};
const docRoot = {};
const view = shallowRef("request");
const views = computed(() => [
  { value: "request", label: t("Request") },
  { value: "response", label: t("Response") },
]);
const isSubscription = computed(() => operation.value.kind === "subscription");
const active = computed(() => props.playground.status.value !== "closed");
const examples = computed(() =>
  operation.value.examples.map((example, i) => ({
    value: i,
    label: example.name ?? String(i + 1),
  })),
);
const requestClassName = computed(() => cn(view.value !== "request" && "max-md:hidden"));
const responseClassName = computed(() =>
  cn("md:border-s", view.value !== "response" && "max-md:hidden"),
);

function onSubmit(event: Event) {
  event.preventDefault();
  const { playground } = props;
  if (isSubscription.value) {
    if (active.value) return playground.stop();
    if (!playground.url.value) return;
    playground.subscribe();
  } else {
    if (!playground.url.value && !fetcher) return;
    void playground.send();
  }

  view.value = "response";
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSubmit(event);
}
</script>

<template>
  <StfProvider :value="playground.stf">
    <SchemaProvider :doc-root="docRoot" :read-only="false" write-only :Markdown="Markdown">
      <div class="flex min-h-0 flex-1 flex-col" @keydown="onKeyDown">
        <div class="flex h-12 shrink-0 items-center gap-2 ps-4 pe-2 sm:ps-5">
          <DialogTitle class="truncate text-sm font-medium">{{ operation.title }}</DialogTitle>
          <KindLabel :kind="operation.kind" class="text-xs" />
          <span
            v-if="operation.field.deprecationReason != null"
            class="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400"
            >{{ t("Deprecated") }}</span
          >
          <div class="ms-auto flex items-center gap-1">
            <RequestExampleSelect
              :items="examples"
              :value="operation.selected"
              :disabled="active"
              @update:value="playground.select"
            />
            <DialogClose as-child>
              <button :aria-label="t('Close')" :class="iconButtonClassName"><X /></button>
            </DialogClose>
          </div>
        </div>
        <!-- One form, so Enter in any input sends. -->
        <form novalidate class="contents" @submit="onSubmit">
          <EndpointBar :playground="playground" />
          <ViewSwitch v-model:value="view" :items="views" />
          <div
            class="mx-3 mb-3 grid min-h-0 flex-1 overflow-hidden rounded-xl border bg-fd-card sm:mx-4 sm:mb-4 md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]"
          >
            <RequestPanel
              :key="playground.loaded.value"
              :query="playground.query.value"
              :locked="active"
              :class="requestClassName"
              @update:query="playground.setQuery"
              @reset="playground.reset"
            />
            <ResponsePanel :playground="playground" :class="responseClassName" />
          </div>
        </form>
      </div>
    </SchemaProvider>
  </StfProvider>
</template>
