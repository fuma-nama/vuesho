<script setup lang="ts">
import { h, type PropType, type VNodeChild } from "vue";
import type { NotionRichText } from "../blocks";
import { colorAttribute, getNotionColorClassName } from "../colors";
import { getSafeHref } from "../url";

const props = defineProps({ item: { type: Object as PropType<NotionRichText>, required: true } });

const codeClass = "rounded-md bg-fd-muted px-1 py-0.5 font-mono text-[0.875em]";
const linkClass = "font-medium text-fd-primary underline underline-offset-4";

function value(item: NotionRichText): VNodeChild {
  if (item.type === "equation") {
    // An equation renders as its LaTeX source, since the package ships no math renderer.
    return h("span", { class: "font-mono", "data-notion-equation": "" }, item.equation.expression);
  }
  if (item.type !== "mention") return item.plain_text;
  if (item.mention.type === "date") {
    return h(
      "time",
      { datetime: item.mention.date.start, "data-notion-mention": "date" },
      item.plain_text,
    );
  }
  return h("span", { "data-notion-mention": item.mention.type }, item.plain_text);
}

function Node(): VNodeChild {
  const { item } = props;
  const { annotations } = item;
  let node = value(item);
  if (annotations.code) node = h("code", { class: codeClass }, [node]);
  if (annotations.bold) node = h("strong", null, [node]);
  if (annotations.italic) node = h("em", null, [node]);
  if (annotations.strikethrough) node = h("s", null, [node]);
  if (annotations.underline) node = h("u", null, [node]);

  const href = getSafeHref(item.href);
  if (href) node = h("a", { class: linkClass, href }, [node]);

  // only colored runs need a wrapper, the rest render as plain text nodes
  const className = getNotionColorClassName(annotations.color, true);
  if (!className) return node;
  return h("span", { class: className, "data-notion-color": colorAttribute(annotations.color) }, [
    node,
  ]);
}
</script>

<template>
  <Node />
</template>
