<script setup lang="ts">
import { computed, h, shallowRef, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { PanelHeader } from "../panels";
import { Segmented, SegmentedList, SegmentedPanel } from "../../segmented";
import ClearButton from "./ClearButton.vue";
import { formatDuration, formatSize, getStatusInfo } from "./status";

/**
 * The response of a request, with the default slot as its body. The slot `actions` holds buttons before the clear
 * button.
 */
const props = defineProps<
  {
    status: number;
    /** In milliseconds. */
    duration: number;
    /** The size of the body in bytes. An empty body replaces the default slot. */
    size: number;
    url: string;
    /** Shown in a tab beside the body. */
    headers?: [name: string, value: string][];
    /** Turns its indicator amber, like for a successful response with errors. */
    warning?: boolean;
    class?: HTMLAttributes["class"];
  } & /* @vue-ignore */ HTMLAttributes
>();
const emit = defineEmits<{ clear: [] }>();
defineSlots<{ default?: () => unknown; actions?: () => unknown }>();
const t = useTranslations({ note: "playground result display" });
const tStatus = useTranslations({ note: "playground status info" });
const statusInfo = computed(() => getStatusInfo(props.status, tStatus));
const view = shallowRef("body");

const className = computed(() => cn("flex min-h-0 flex-1 flex-col", props.class));
const dotClassName = computed(() =>
  cn(
    "size-2 shrink-0 rounded-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:starting:scale-0",
    props.warning ? "bg-amber-500" : statusInfo.value.color,
  ),
);
const actionsClassName = computed(() =>
  cn("flex shrink-0 items-center", !props.headers && "ms-auto"),
);
const HeadersLabel = () => [
  t("Headers"),
  h("span", { class: "text-fd-muted-foreground tabular-nums" }, props.headers?.length),
];
const tabs = computed(() => [
  { value: "body", label: t("Body") },
  { value: "headers", label: HeadersLabel },
]);
</script>

<template>
  <div :class="className">
    <Segmented v-model="view" class="flex min-h-0 flex-1 flex-col">
      <PanelHeader>
        <span :class="dotClassName" />
        <p class="min-w-0 truncate text-[0.8125rem] font-medium">
          <span class="tabular-nums">{{ status }}</span>
          {{ " " }}
          <span class="font-normal text-fd-muted-foreground">{{ statusInfo.description }}</span>
        </p>
        <p class="hidden shrink-0 text-xs text-fd-muted-foreground tabular-nums @md:block">
          {{ formatDuration(duration) }} · {{ formatSize(size) }}
        </p>
        <SegmentedList v-if="headers" class="ms-auto shrink-0" :items="tabs" />
        <div :class="actionsClassName">
          <slot name="actions" />
          <ClearButton @click="emit('clear')" />
        </div>
      </PanelHeader>
      <SegmentedPanel value="body" class="min-h-0 flex-1 overflow-auto">
        <slot v-if="size > 0" />
        <div v-else class="flex h-full flex-col items-center justify-center gap-1 p-6 text-center">
          <p class="text-4xl font-light tracking-tight tabular-nums">{{ status }}</p>
          <p class="text-sm text-fd-muted-foreground">{{ t("Empty response body") }}</p>
        </div>
      </SegmentedPanel>
      <SegmentedPanel v-if="headers" value="headers" class="min-h-0 flex-1 overflow-auto">
        <p class="border-b px-4 py-2.5 font-mono text-xs break-all text-fd-muted-foreground">
          {{ url }}
        </p>
        <dl class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] font-mono text-xs">
          <template v-for="[name, value] in headers" :key="name">
            <dt class="truncate border-b py-2 ps-4 pe-2 text-fd-muted-foreground">{{ name }}</dt>
            <dd class="border-b border-s px-3 py-2 break-all">{{ value }}</dd>
          </template>
        </dl>
      </SegmentedPanel>
    </Segmented>
  </div>
</template>
