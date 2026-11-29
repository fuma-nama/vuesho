<script setup lang="ts">
import type { PropType } from "vue";
import { useAnchorId } from "@vuesho/api-docs/ui/auto-anchor";
import type { SchemaUIProps } from "@vuesho/api-docs/ui/components/schema";
import { useComponents, type SchemaViewRoot } from "@vuesho/graphql/client";

/**
 * The Schema UI of the page, with the anchor ID of the root schema resolved.
 */
const props = defineProps({
  /** A field-like root, or a schema coordinate like `Query.orders`. */
  root: { type: [Object, String] as PropType<SchemaViewRoot | string>, required: true },
  client: {
    type: Object as PropType<Omit<SchemaUIProps, "generated" | "rootId">>,
    required: true,
  },
});
const { SchemaUI: Comp } = useComponents();
const rootId = useAnchorId(() => [props.client.name]);
</script>

<template>
  <component :is="Comp" :root="root" :client="{ ...client, rootId }" />
</template>
