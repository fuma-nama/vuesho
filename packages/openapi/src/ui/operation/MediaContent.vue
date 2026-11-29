<script setup lang="ts">
import type { PropType } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { CopyTypeScript } from "@vuesho/api-docs/ui/components/copy-typescript";
import { useOpenAPI, useOperation } from "@vuesho/openapi/client";
import { SchemaUI } from "../components/schema";

/** The schema of a request body or a response in a media type. The slot `selector` selects the media type. */
const props = defineProps({
  schema: { type: [Object, Boolean] as PropType<JsonSchema>, default: undefined },
  required: { type: Boolean, default: undefined },
  request: { type: Boolean, default: false },
});
const info = useOperation();
const openapi = useOpenAPI();

function generate() {
  const { generateTypeScriptDefinitions, doc } = openapi.value;
  if (!generateTypeScriptDefinitions || props.schema === undefined) return;
  return generateTypeScriptDefinitions(props.schema, {
    name: props.request ? "RequestBody" : "ResponseBody",
    readOnly: !props.request,
    writeOnly: props.request,
    document: doc.bundled,
  });
}
</script>

<template>
  <div
    v-if="!schema"
    class="not-prose flex h-9 items-center rounded-xl border bg-fd-card ps-1.5 pe-1 text-[0.8125rem]"
  >
    <slot name="selector" />
  </div>
  <SchemaUI
    v-else
    :client="{ name: request ? 'body' : 'response', as: 'body', required }"
    :root="schema"
    :read-only="!request || info.method === 'get'"
    :write-only="request && info.method !== 'get'"
  >
    <template #selector><slot name="selector" /></template>
    <template v-if="openapi.generateTypeScriptDefinitions" #actions>
      <CopyTypeScript :name="request ? 'request body' : 'response body'" :generate="generate" />
    </template>
  </SchemaUI>
</template>
