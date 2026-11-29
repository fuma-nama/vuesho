<script setup lang="ts">
import { h, type FunctionalComponent, type VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import { toVNodes } from "vuesho/ui/hast";
import { cn } from "cn";

const props = defineProps<{
  highlighter: Pick<Highlighter, "codeToHast">;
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

function Code(): VNodeChild {
  return toVNodes(props.highlighter.codeToHast(props.code, { lang: props.lang }), {
    components: { pre },
  });
}
</script>

<template>
  <Code />
</template>
