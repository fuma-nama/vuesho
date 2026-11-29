<script setup lang="ts">
import { a, h1, h2, h3, h4, h5, h6, table } from "vuesho/components";
import LivePre from "./LivePre.vue";
import Pre from "./Pre.vue";
import { renderers } from "./parse";

const props = defineProps<{ text: string; live: boolean }>();
// only words that stream in fade, a chat from history renders plain text
const { Markdown } = props.live ? renderers.streamed : renderers.plain;
// The Markdown elements of `vuesho/components`, as in a page, so links follow the router and tables scroll, and the
// chat's own code block, highlighted once its block settles. `span` stays a plain element, so the spans that fade in
// keep their nodes and their animation as words stream in.
const markdown = { a, table, h1, h2, h3, h4, h5, h6, span: "span" } as const;
const components = { ...markdown, pre: Pre };
const liveComponents = { ...markdown, pre: LivePre };
</script>

<template>
  <Markdown :components="live ? liveComponents : components">{{ text }}</Markdown>
</template>
