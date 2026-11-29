<script setup lang="ts">
import { computed, useSlots, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  getUrlParts,
  isUrlProtocol,
  resolveServerUrl,
  useAsyncAPI,
  useOperation,
  useServer,
} from "@vuesho/asyncapi/client";
import { DirectionBadge } from "../../components/direction";
import Address from "./Address.vue";
import AddressLabel from "./AddressLabel.vue";
import ServerRow from "./ServerRow.vue";

/**
 * The channel address of the operation and which way its messages go, with the server below. The default slot goes at
 * the end of its first row.
 */
const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const slots = useSlots();
const t = useTranslations({ note: "message direction" });
const operation = useOperation();
const asyncapi = useAsyncAPI();
const { servers, server } = useServer();
const schema = computed(() => (server.value ? servers.value[server.value.id] : undefined));
const parts = computed(() => {
  const selected = server.value;
  let path = operation.value.channel.address;
  let base: string | undefined;

  if (selected && schema.value) {
    if (isUrlProtocol(schema.value.protocol) && path) {
      [base, path] = getUrlParts(schema.value, selected.variables, path);
      path ||= "/";
    } else {
      base = resolveServerUrl(schema.value, selected.variables);
    }
  }
  return { path, base };
});
const title = computed(() => {
  const app = asyncapi.value.doc.dereferenced.info.title;
  return operation.value.action === "send"
    ? t("{app} sends these messages to you", { variables: { app } })
    : t("You send these messages to {app}", { variables: { app } });
});
const className = computed(() =>
  cn(
    "not-prose @container overflow-hidden rounded-xl border bg-fd-card text-sm text-fd-card-foreground",
    props.class,
  ),
);
// It reads the slots, which aren't reactive, so it runs on each render.
const addressClassName = () =>
  cn(
    "flex min-w-0 flex-1 items-center overflow-x-auto font-mono text-[0.8125rem] [scrollbar-width:none]",
    // A narrow bar gives the address its own line under the actions.
    slots.default && "@max-lg:order-last @max-lg:basis-full @max-lg:pt-1.5 @max-lg:pb-1",
  );
</script>

<template>
  <div :class="className">
    <div class="flex min-h-11 flex-wrap items-center gap-x-1.5 p-1.5 ps-3.5">
      <DirectionBadge :action="operation.action" :title="title" class="me-1.5" />
      <div :class="addressClassName()">
        <AddressLabel
          v-if="schema && !isUrlProtocol(schema.protocol) && parts.path"
          :protocol="schema.protocol"
          :channel="operation.channel"
        />
        <Address v-if="parts.path" :value="parts.path" />
      </div>
      <div v-if="$slots.default" class="ms-auto flex shrink-0"><slot /></div>
    </div>
    <ServerRow v-if="parts.base" :url="parts.base" />
  </div>
</template>
