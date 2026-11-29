<script setup lang="ts">
import { computed, type HTMLAttributes, type PropType } from "vue";
import type { SchemaData } from "@vuesho/api-docs/json-schema";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { cn } from "cn";
import { tagClassName } from "./context";
import OpenTag from "./OpenTag.vue";

const props = defineProps({
  schema: { type: Object as PropType<SchemaData>, required: true },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const infoTags = computed(() => props.schema.infoTags ?? []);
const className = computed(() =>
  cn("flex flex-col gap-2 wrap-break-word text-fd-muted-foreground", props.class),
);
const inlineClassName = cn(tagClassName, "inline-flex max-w-full items-baseline gap-1.5");
</script>

<template>
  <div v-if="schema.description || infoTags.length > 0" :class="className">
    <div v-if="schema.description" class="prose-no-margin">
      <RenderNode :node="schema.description" />
    </div>
    <div v-if="infoTags.length > 0" class="flex flex-wrap gap-1.5">
      <template v-for="(tag, i) in infoTags" :key="i">
        <RenderNode v-if="'node' in tag" :node="tag.node" />
        <OpenTag v-else-if="'open' in tag" :label="tag.label" :value="tag.value" :open="tag.open" />
        <div
          v-else-if="'list' in tag"
          class="not-prose flex w-full flex-wrap items-center gap-1.5 text-xs"
        >
          <RenderNode :node="tag.label" />
          <code v-for="(item, j) in tag.list" :key="j" :class="tagClassName">{{ item }}</code>
        </div>
        <div v-else-if="tag.block" class="not-prose flex w-full flex-col gap-1.5 text-xs">
          <RenderNode :node="tag.label" />
          <RenderNode :node="tag.value" />
        </div>
        <div v-else :class="inlineClassName">
          <span class="not-prose shrink-0 text-fd-muted-foreground"
            ><RenderNode :node="tag.label"
          /></span>
          <div v-if="tag.prose" class="prose-xs prose-no-margin min-w-0 flex-1">
            <RenderNode :node="tag.value" />
          </div>
          <code v-else class="not-prose min-w-0"><RenderNode :node="tag.value" /></code>
        </div>
      </template>
    </div>
  </div>
</template>
