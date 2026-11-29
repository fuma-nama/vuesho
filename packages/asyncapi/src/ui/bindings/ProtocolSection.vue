<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { useOperation, useServer } from "@vuesho/asyncapi/client";
import { SectionHeader } from "../operation/section";
import { cardClassName, titleClassName } from "./classes";
import { getProtocolBinding } from "./protocols";
import { useBindings } from "./use-bindings";

/**
 * The protocol details of the operation for the selected server: the bindings of its server, channel and operation. A
 * binding with nothing to show readers is hidden, since it has no field (`dd`).
 */
defineProps<{ headingLevel: number }>();
const t = useTranslations({ note: "bindings" });
const operation = useOperation();
const { server, servers } = useServer();
const serverBindings = useBindings(() => server.value && servers.value[server.value.id]?.bindings);
const channelBindings = useBindings(() => operation.value.channel.bindings);
const operationBindings = useBindings(() => operation.value.operation.bindings);
const levels = computed(
  () =>
    [
      { key: "Server", title: t("Server"), bindings: serverBindings.value },
      { key: "Channel", title: t("Channel"), bindings: channelBindings.value },
      { key: "Operation", title: t("Operation"), bindings: operationBindings.value },
    ] as const,
);
const protocols = computed(() => {
  const out = new Set<string>();
  for (const { bindings } of levels.value)
    for (const protocol of bindings.keys()) out.add(protocol);
  return Array.from(out, (protocol) => ({ protocol, definition: getProtocolBinding(protocol) }));
});
</script>

<template>
  <section
    v-for="{ protocol, definition } in protocols"
    :key="protocol"
    class="mt-10 hidden first:mt-0 has-[dd]:block"
  >
    <SectionHeader :id="`protocol-${protocol}`" :depth="headingLevel" :title="definition.label" />
    <div :class="cardClassName">
      <template v-for="{ key, title, bindings } in levels" :key="key">
        <div v-if="bindings.get(protocol)" class="hidden has-[dd]:block">
          <p :class="titleClassName">{{ title }}</p>
          <component :is="definition[key]" :binding="bindings.get(protocol)!" />
        </div>
      </template>
    </div>
  </section>
</template>
