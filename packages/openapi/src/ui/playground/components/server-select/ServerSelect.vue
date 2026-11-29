<script setup lang="ts">
import { computed, h, type HTMLAttributes, type PropType } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  ServerPopover,
  ServerVariables,
  type ServerOption,
} from "@vuesho/api-docs/ui/components/playground/server-select";
import { useServer } from "@vuesho/openapi/client";

/** The base URL of requests, which selects the server and edits its variables. */
const props = defineProps({
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const { servers, server, resolveUrl, setServer, setServerVariables } = useServer();
const t = useTranslations({ note: "playground server select" });
const base = computed(() => resolveUrl().replace(/\/$/, ""));
const baseClassName = computed(() => cn("truncate ps-1.5 text-fd-muted-foreground", props.class));
const serverSchema = computed(() => {
  const selected = server.value;
  return selected ? servers.value?.find((item) => item.url === selected.url) : undefined;
});
const options = computed(() =>
  (servers.value ?? []).map((item): ServerOption => ({
    value: item.url!,
    hasVariables: item.variables !== undefined,
    label: () => [
      h("span", { class: "block font-mono text-[0.8125rem] break-all" }, item.url),
      item.description &&
        h("span", { class: "mt-0.5 block text-xs text-fd-muted-foreground" }, item.description),
    ],
  })),
);
</script>

<template>
  <span v-if="!servers || servers.length === 0" :class="baseClassName">{{ base }}</span>
  <ServerPopover
    v-else
    :label="base"
    :title="t('Server URL')"
    :value="server?.url"
    :class="props.class"
    :options="options"
    @update:value="setServer"
  >
    <ServerVariables
      v-if="server?.variables && serverSchema?.variables"
      :key="server.url"
      :default-values="server.variables"
      :variables="serverSchema.variables"
      @change="setServerVariables"
    />
  </ServerPopover>
</template>
