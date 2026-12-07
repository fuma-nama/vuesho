<script setup lang="ts">
import type { Root } from "hast";
import type { VNodeChild } from "vue";
import { a, h1, h2, h3, h4, h5, h6, pre, table } from "vuesho/components";
import { Accordion, Accordions } from "vuesho/ui/components/accordion";
import { toVNodes } from "vuesho/ui/hast";

/**
 * Renders a Linear document with the Markdown components of `vuesho/components`, and its collapsible sections as
 * accordions. An image stays a plain `<img>`, as in `@fumadocs/linear`.
 */
const props = defineProps<{
  /** The document, as a tree of HTML. */
  tree: Root;
}>();
const components = {
  a,
  pre,
  table,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  "linear-accordions": Accordions,
  "linear-accordion": Accordion,
};

function Content(): VNodeChild {
  return toVNodes(props.tree, { components });
}
</script>

<template>
  <Content />
</template>
