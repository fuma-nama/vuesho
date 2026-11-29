<script setup lang="ts">
import { computed, type FunctionalComponent, type PropType } from "vue";
import { richTextToPlainText, type NotionBlockOfType } from "../blocks";
import { CodeBlock, Pre } from "vuesho/ui/components/codeblock";
import { useRenderContext } from "./context";

const props = defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"code">>, required: true },
});
const context = useRenderContext();
const code = computed(() => richTextToPlainText(props.block.code.rich_text));
// `title` renders as a figure caption, which is text-only
const title = computed(() => richTextToPlainText(props.block.code.caption) || undefined);
const Highlighted: FunctionalComponent = () =>
  context.highlightCode ? context.highlightCode(code.value, props.block.code.language) : code.value;
</script>

<template>
  <CodeBlock :title="title" data-notion-block="code" :data-notion-language="block.code.language">
    <Pre><Highlighted /></Pre>
  </CodeBlock>
</template>
