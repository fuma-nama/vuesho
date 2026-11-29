<script setup lang="ts">
import { computed } from "vue";
import { ClientCodeBlock } from "../../components/codeblock";

/** A schema in a format other than JSON Schema, like Avro or Protobuf, as it is. */
const props = defineProps<{ name: string; schema: unknown; schemaFormat: string }>();
// A document is parsed, so only a schema written as a string, like Protobuf, isn't an object.
const block = computed(() =>
  typeof props.schema === "string"
    ? { lang: props.schemaFormat.includes("protobuf") ? "proto" : "text", code: props.schema }
    : { lang: "json", code: JSON.stringify(props.schema, null, 2) },
);
const codeblock = { class: "my-0 rounded-none border-0 bg-transparent shadow-none" };
</script>

<template>
  <div class="not-prose overflow-hidden rounded-xl border bg-fd-card">
    <div class="flex h-9 items-center gap-2 border-b ps-3 pe-2 text-[0.8125rem]">
      <span class="font-mono font-medium">{{ name }}</span>
      <code class="ms-auto truncate text-xs text-fd-muted-foreground">{{ schemaFormat }}</code>
    </div>
    <ClientCodeBlock :lang="block.lang" :code="block.code" :codeblock="codeblock" />
  </div>
</template>
