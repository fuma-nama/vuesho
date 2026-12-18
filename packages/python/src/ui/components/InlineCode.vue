<script setup lang="ts">
import { h, type FunctionalComponent } from "vue";
import type { Highlighter } from "vuesho/highlight";
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock.core";
import { cn } from "cn";

const props = defineProps<{
  highlighter: Highlighter;
  lang: string;
  code: string;
  class?: string;
}>();

// The `<pre>` of the highlighted code renders as a `<span>`, with the class of the component and the one the highlighter
// gives it. A functional component without props receives that class in `own` and would inherit it too, so
// `inheritAttrs: false` keeps it once.
const pre: FunctionalComponent<{ class?: string }> = (own, { slots }) =>
  h("span", { ...own, class: cn(props.class, own.class) }, slots);
pre.inheritAttrs = false;
const components = { pre };
</script>

<template>
  <DynamicCodeBlock :highlighter="highlighter" :lang="lang" :code="code" :components="components" />
</template>
