<script setup lang="ts">
import { a, h1, h2, h3, h4, h5, h6, table } from "vuesho/components";
import LivePre from "./LivePre.vue";
import Pre from "./Pre.vue";
import { renderers } from "./parse";

const props = defineProps<{ text: string; live: boolean }>();
const { Markdown } = props.live ? renderers.streamed : renderers.plain;
// A plain `span`, so the spans that fade in keep their nodes as words stream in.
const markdown = { a, table, h1, h2, h3, h4, h5, h6, span: "span" } as const;
const components = { ...markdown, pre: Pre };
const liveComponents = { ...markdown, pre: LivePre };
</script>

<template>
  <Markdown :components="live ? liveComponents : components">{{ text }}</Markdown>
</template>
