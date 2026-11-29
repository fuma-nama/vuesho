<script setup lang="ts">
import type { PropType } from "vue";
import type { SchemaUINode } from "@vuesho/api-docs/json-schema";
import { ChevronRightIcon } from "../../../icons";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { cn } from "cn";
import { tagClassName, useTypeContext } from "./context";

/** A tag that opens a schema, like the type of a property. */
defineProps({
  label: { type: null as unknown as PropType<SchemaUINode>, default: undefined },
  value: { type: null as unknown as PropType<SchemaUINode>, default: undefined },
  open: { type: Object as PropType<{ name: string; $ref: string }>, required: true },
});
const { open: openSchema, isExpanded } = useTypeContext();
const className = cn(
  tagClassName,
  "group/open inline-flex max-w-full items-center gap-1.5 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring aria-expanded:bg-fd-accent",
);
</script>

<template>
  <button
    type="button"
    :aria-expanded="isExpanded?.(open.name, open.$ref)"
    :class="className"
    @click="openSchema(open.name, open.$ref)"
  >
    <span class="not-prose shrink-0 text-fd-muted-foreground"><RenderNode :node="label" /></span>
    <code v-if="value" class="not-prose min-w-0 truncate"><RenderNode :node="value" /></code>
    <ChevronRightIcon
      class="size-3 shrink-0 text-fd-muted-foreground transition-transform duration-200 group-hover/open:translate-x-0.5 motion-reduce:transition-none"
    />
  </button>
</template>
