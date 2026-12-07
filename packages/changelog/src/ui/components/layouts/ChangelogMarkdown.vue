<script lang="ts">
import { createMarkdownRenderer } from "vuesho/ui/markdown";
import { gfm } from "vuesho/markdown/gfm";

const { Markdown } = createMarkdownRenderer({ markdownItPlugins: [gfm] });
</script>

<script setup lang="ts">
import { a, h1, h2, h3, h4, h5, h6, table } from "vuesho/components";
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock";

/** The `content` of an entry, its Markdown, which the index view renders, as Fumapress's renders its `body` itself. */
defineProps<{ content: string }>();
// A plain `img` for the images of the notes, as the changelog of Fumadocs renders them.
const components = { a, table, h1, h2, h3, h4, h5, h6, img: "img", pre: DynamicCodeBlock } as const;
</script>

<template>
  <Markdown :components="components">{{ content }}</Markdown>
</template>
