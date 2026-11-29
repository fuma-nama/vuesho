<script setup lang="ts">
import type { Root } from "hast";
import type { VNodeChild } from "vue";
import { a, h1, h2, h3, h4, h5, h6, img, pre, table } from "vuesho/components";
import { toVNodes } from "vuesho/ui/hast";
import { ObsidianCallout, ObsidianCalloutBody, ObsidianCalloutTitle } from "../ui";

/**
 * Renders a note with the Markdown elements of `vuesho/components` and the callouts of Obsidian, as the renderer of
 * `fumadocs-obsidian` renders its tree with the components it is given. The tree has the tags of HTML, in lowercase.
 */
const props = defineProps<{ tree: Root }>();
const components = {
  a,
  img,
  pre,
  table,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  "obsidian-callout": ObsidianCallout,
  "obsidian-callout-title": ObsidianCalloutTitle,
  "obsidian-callout-body": ObsidianCalloutBody,
};

function Content(): VNodeChild {
  return toVNodes(props.tree, { components });
}
</script>

<template>
  <Content />
</template>
