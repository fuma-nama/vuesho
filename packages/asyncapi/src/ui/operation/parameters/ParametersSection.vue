<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import type { AsyncAPI } from "@vuesho/asyncapi";
import { useOperation, type OperationParameter } from "@vuesho/asyncapi/client";
import { useBindings } from "../../bindings";
import { SchemaUI } from "../../components/schema";
import { SectionHeader } from "../section";
import ObjectParameters from "./ObjectParameters.vue";

/**
 * The parameters of the channel address, and the query and the headers of a connection from the bindings of the
 * selected server.
 */
defineProps<{ headingLevel: number }>();
const t = useTranslations({ note: "operation page" });
const operation = useOperation();
const channelBindings = useBindings(() => operation.value.channel.bindings);
const operationBindings = useBindings(() => operation.value.operation.bindings);
const ws = computed(() => channelBindings.value.get("ws") as AsyncAPI.WsChannelBinding | undefined);
const http = computed(
  () => operationBindings.value.get("http") as AsyncAPI.HttpOperationBinding | undefined,
);

function rootOf({ parameter, schema }: OperationParameter): JsonSchema {
  if (!parameter.location) return schema;
  const note = t("Its value is at {location} of messages.", {
    variables: { location: `\`${parameter.location}\`` },
  });
  return {
    ...(schema as object),
    description: parameter.description ? `${parameter.description}\n\n${note}` : note,
  };
}
</script>

<template>
  <template v-if="operation.parameters.length > 0">
    <SectionHeader id="parameters" :depth="headingLevel" :title="t('Address Parameters')" />
    <AnchorSection :segments="['parameters']">
      <div class="rounded-xl border bg-fd-card px-3">
        <SchemaUI
          v-for="item in operation.parameters"
          :key="item.name"
          :client="{ name: item.name, required: true }"
          :root="rootOf(item)"
        />
      </div>
    </AnchorSection>
  </template>
  <ObjectParameters
    id="query"
    :title="t('Query Parameters')"
    :schema="ws?.query ?? http?.query"
    :heading-level="headingLevel"
  />
  <ObjectParameters
    id="headers"
    :title="t('Handshake Headers')"
    :schema="ws?.headers"
    :heading-level="headingLevel"
  />
</template>
