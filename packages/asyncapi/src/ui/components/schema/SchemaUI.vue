<script setup lang="ts">
import { h, type PropType, type VNodeChild } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { useAnchorId } from "@vuesho/api-docs/ui/auto-anchor";
import type { SchemaUIProps } from "@vuesho/api-docs/ui/components/schema";
import { useComponents, useRenderContext } from "@vuesho/asyncapi/client";

/**
 * The Schema UI of the page, with the anchor ID of the root schema resolved. `selector` and `actions` of `client` are
 * also slots of the same name.
 */
const props = defineProps({
  root: { type: [Object, Boolean] as PropType<JsonSchema>, required: true },
  readOnly: { type: Boolean, default: false },
  writeOnly: { type: Boolean, default: false },
  /** Defaults to `schemaUI.showExample` of the render options. */
  showExample: { type: Boolean, default: undefined },
  client: {
    type: Object as PropType<Omit<SchemaUIProps, "generated" | "rootId">>,
    required: true,
  },
});
defineSlots<{ selector?: () => VNodeChild; actions?: () => VNodeChild }>();
const { SchemaUI: Comp, Markdown, CodeBlock } = useComponents();
const { schemaUI } = useRenderContext();
// The renderers stay the same object, since the Schema UI is generated again when they change.
const renderMarkdown = (md: string) => h(Markdown, { md });
const renderCodeblock = (opts: { lang: string; code: string }) => h(CodeBlock, opts);
const rootId = useAnchorId(() => [props.client.name]);
</script>

<template>
  <component
    :is="Comp"
    :render-markdown="renderMarkdown"
    :render-codeblock="renderCodeblock"
    :show-example="showExample ?? schemaUI?.showExample"
    :root="root"
    :read-only="readOnly"
    :write-only="writeOnly"
    :client="{ ...client, rootId }"
  >
    <template v-if="$slots.selector" #selector><slot name="selector" /></template>
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </component>
</template>
