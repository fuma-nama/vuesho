<script lang="ts">
import { createMarkdownRenderer } from "vuesho/ui/markdown";
import { gfm } from "vuesho/markdown/gfm";

const { Markdown } = createMarkdownRenderer({ markdownItPlugins: [gfm] });
</script>

<script setup lang="ts">
import { computed, type Component } from "vue";
import { a, h1, h2, h3, h4, h5, h6, table } from "vuesho/components";
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock";

/** Renders Markdown text. */
const props = defineProps<{
  md: string;
  /** Renders the code blocks, from their `lang` and `code`. @defaultValue the default code block */
  codeBlock?: Component<{ lang: string; code: string }>;
}>();
const components = computed(() => ({
  a,
  table,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  img: "img" as const,
  pre: props.codeBlock ?? DynamicCodeBlock,
}));
</script>

<template>
  <Markdown :components="components">{{ md }}</Markdown>
</template>
