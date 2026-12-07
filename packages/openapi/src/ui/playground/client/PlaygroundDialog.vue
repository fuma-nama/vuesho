<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, type Component, type PropType } from "vue";
import { X } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { DialogClose, DialogTitle } from "reka-ui";
import { iconButtonClassName, ViewSwitch } from "@vuesho/api-docs/ui/components/playground/panels";
import { useOperation } from "@vuesho/openapi/client";
import type {
  Playground,
  PlaygroundClientOptions,
  ResultDisplayProps,
} from "@vuesho/openapi/playground";
import { RequestPanel } from "../components/request-panel";
import { ResponsePanel } from "../components/response-panel";
import { UrlBar } from "../components/url-bar";
import ExampleSelect from "./ExampleSelect.vue";

const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
  renderParameterField: {
    type: Function as PropType<PlaygroundClientOptions["renderParameterField"]>,
    default: undefined,
  },
  renderBodyField: {
    type: Function as PropType<PlaygroundClientOptions["renderBodyField"]>,
    default: undefined,
  },
  ResultDisplay: {
    type: [Object, Function] as PropType<Component<ResultDisplayProps>>,
    default: undefined,
  },
});
const t = useTranslations({ note: "playground" });
const info = useOperation();
const { response, isSending, send, clearResponse } = props.playground;
const view = shallowRef("request");
const views = computed(() => [
  { value: "request", label: t("Request") },
  { value: "response", label: t("Response") },
]);
const pathParameters = computed(
  () => info.value.parameters.find((group) => group.in === "path")?.items ?? [],
);
const requestClassName = computed(() => cn(view.value !== "request" && "max-md:hidden"));
const responseClassName = computed(() =>
  cn("md:border-s", view.value !== "response" && "max-md:hidden"),
);

const root = useTemplateRef("root");

async function onSubmit(e: Event) {
  e.preventDefault();
  const invalid = root.value?.querySelector<HTMLTextAreaElement>(
    "textarea[data-json-editor]:invalid",
  );
  if (invalid) {
    view.value = "request";
    await nextTick();
    invalid.focus();
    invalid.reportValidity();
    return;
  }

  void send();
  view.value = "response";
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void onSubmit(e);
}
</script>

<template>
  <div ref="root" class="flex min-h-0 flex-1 flex-col" @keydown="onKeyDown">
    <div class="flex h-12 shrink-0 items-center gap-2 ps-4 pe-2 sm:ps-5">
      <DialogTitle class="truncate text-sm font-medium">{{ info.title }}</DialogTitle>
      <span
        v-if="info.operation.deprecated"
        class="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400"
      >
        {{ t("Deprecated") }}
      </span>
      <div class="ms-auto flex items-center gap-1">
        <ExampleSelect />
        <DialogClose as-child>
          <button :aria-label="t('Close')" :class="iconButtonClassName">
            <X />
          </button>
        </DialogClose>
      </div>
    </div>
    <form novalidate class="shrink-0 px-3 pb-3 sm:px-4" @submit="onSubmit">
      <UrlBar
        :method="info.method"
        :route="info.path"
        :parameters="pathParameters"
        :deprecated="info.operation.deprecated"
        :loading="isSending"
      />
    </form>
    <ViewSwitch v-model:value="view" :items="views" />
    <div
      class="mx-3 mb-3 grid min-h-0 flex-1 overflow-hidden rounded-xl border bg-fd-card sm:mx-4 sm:mb-4 md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]"
    >
      <RequestPanel
        :playground="playground"
        :render-parameter-field="renderParameterField"
        :render-body-field="renderBodyField"
        :class="requestClassName"
        @submit="onSubmit"
      />
      <ResponsePanel
        :response="response"
        :loading="isSending"
        :ResultDisplay="ResultDisplay"
        :class="responseClassName"
        @reset="clearResponse"
      />
    </div>
  </div>
</template>
