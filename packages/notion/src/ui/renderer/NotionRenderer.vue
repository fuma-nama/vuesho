<script setup lang="ts">
import { computed, provide, type PropType } from "vue";
import { cn } from "cn";
import {
  blocksToTableOfContents,
  getNotionFileUrl,
  type NotionAssetBlock,
  type NotionBlock,
} from "../blocks";
import { RenderKey, type NotionCodeHighlighter, type NotionComponents } from "./context";
import NotionBlocks from "./NotionBlocks.vue";

// Without `highlightCode`, the source highlights the code with Shiki while it renders, by awaiting it. A Vue component
// renders at once, so its code blocks are plain then, and a highlighter gives code that is ready, like the theme of the
// plugin gives the code that the server highlighted.
const props = defineProps({
  blocks: { type: Array as PropType<NotionBlock[]>, required: true },
  /** Resolves the URLs of the files of Notion, for example through a proxy that refreshes them. */
  getFileUrl: {
    type: Function as PropType<(block: NotionAssetBlock) => string | undefined>,
    default: getNotionFileUrl,
  },
  /** Highlights the code of a code block. `false`, or none, renders plain code. */
  highlightCode: {
    type: [Function, Boolean] as PropType<NotionCodeHighlighter | false>,
    default: undefined,
  },
  components: { type: Object as PropType<NotionComponents>, default: () => ({}) },
  class: { type: String, default: undefined },
});
const toc = computed(() => blocksToTableOfContents(props.blocks));
provide(RenderKey, {
  get components() {
    return props.components;
  },
  get getFileUrl() {
    return props.getFileUrl;
  },
  get highlightCode() {
    return props.highlightCode;
  },
  get toc() {
    return toc.value;
  },
});
const className = computed(() => cn("wrap-break-word text-fd-foreground", props.class));
</script>

<template>
  <div :class="className" data-notion-renderer="">
    <NotionBlocks :blocks="blocks" />
  </div>
</template>
