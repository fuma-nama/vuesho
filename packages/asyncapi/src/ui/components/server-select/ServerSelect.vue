<script setup lang="ts">
import { computed, Fragment, h, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { idToTitle } from "@vuesho/api-docs";
import { dereference } from "@vuesho/api-docs/json-schema";
import {
  ServerPopover,
  ServerVariables,
  type ServerOption,
  type ServerVariable,
} from "@vuesho/api-docs/ui/components/playground/server-select";
import { useServer } from "@vuesho/asyncapi/client";

/** The server of a connection, which selects one of the servers and edits its variables. */
const props = defineProps<{ label: string; class?: HTMLAttributes["class"] }>();
const { servers, server, resolveUrl, setServer, setServerVariables } = useServer();
const t = useTranslations({ note: "asyncapi server select" });
const ids = computed(() => Object.keys(servers.value));
const variables = computed(() =>
  server.value ? servers.value[server.value.id]?.variables : undefined,
);
const labelClassName = computed(() => cn("truncate px-1.5 text-fd-muted-foreground", props.class));

const options = computed(() =>
  ids.value.map((id): ServerOption => {
    const item = servers.value[id]!;
    const summary = item.summary ?? item.description;

    return {
      value: id,
      hasVariables: item.variables !== undefined,
      label: () =>
        h(Fragment, [
          h("span", { class: "flex items-baseline gap-2" }, [
            h(
              "span",
              { class: "truncate text-[0.8125rem] font-medium" },
              item.title ?? idToTitle(id),
            ),
            h("span", { class: "font-mono text-xs text-fd-muted-foreground" }, [
              item.protocol,
              item.protocolVersion && ` ${item.protocolVersion}`,
            ]),
          ]),
          h(
            "span",
            { class: "mt-0.5 block font-mono text-xs break-all text-fd-muted-foreground" },
            resolveUrl(id),
          ),
          summary &&
            h(
              "span",
              { class: "mt-1 line-clamp-2 block text-xs text-fd-muted-foreground" },
              summary,
            ),
        ]),
    };
  }),
);

const resolved = computed(() => {
  if (!variables.value) return;
  const out: Record<string, ServerVariable> = {};
  for (const [key, item] of Object.entries(variables.value)) out[key] = dereference(item);
  return out;
});
</script>

<template>
  <span v-if="ids.length <= 1 && !variables" :class="labelClassName">{{ label }}</span>
  <ServerPopover
    v-else
    :label="label"
    :title="t('Server')"
    :value="server?.id"
    :options="options"
    :class="props.class"
    @update:value="setServer"
  >
    <ServerVariables
      v-if="server && resolved"
      :key="server.id"
      :default-values="server.variables"
      :variables="resolved"
      @change="setServerVariables"
    />
  </ServerPopover>
</template>
