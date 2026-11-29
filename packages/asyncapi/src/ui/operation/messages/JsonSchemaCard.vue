<script setup lang="ts">
import { computed } from "vue";
import { idToTitle } from "@vuesho/api-docs";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { CopyTypeScript } from "@vuesho/api-docs/ui/components/copy-typescript";
import type { AsyncAPI } from "@vuesho/asyncapi";
import { useAsyncAPI, useRenderContext, type OperationMessage } from "@vuesho/asyncapi/client";
import { SchemaUI } from "../../components/schema";
import type { Part } from "../examples";

/** The properties that readers don't see are hidden, like the `readOnly` ones of a message they send. */
const props = defineProps<{
  item: OperationMessage;
  part: Part;
  schema: AsyncAPI.AsyncAPISchemaObject;
}>();
const { generateTypeScriptDefinitions } = useRenderContext();
const asyncapi = useAsyncAPI();
// Like `PlanetCreatedPayload`.
const typeName = computed(
  () =>
    idToTitle(props.item.id).replace(/\W/g, "") +
    (props.part === "payload" ? "Payload" : "Headers"),
);

function generate() {
  if (!generateTypeScriptDefinitions) return;
  const { received } = props.item;
  return generateTypeScriptDefinitions(props.schema as JsonSchema, {
    name: typeName.value,
    readOnly: received,
    writeOnly: !received,
    document: asyncapi.value.doc.bundled,
  });
}
</script>

<template>
  <SchemaUI
    :client="{ name: part, as: 'body' }"
    :root="schema as never"
    :read-only="item.received"
    :write-only="!item.received"
  >
    <template v-if="part === 'payload' && item.contentType" #selector>
      <span class="min-w-0 px-1.5 font-mono">{{ item.contentType }}</span>
    </template>
    <template v-if="generateTypeScriptDefinitions" #actions>
      <CopyTypeScript :name="part" :generate="generate" />
    </template>
  </SchemaUI>
</template>
