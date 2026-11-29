<script setup lang="ts">
import { computed, h, provide, type PropType } from "vue";
import type { HighlightedCode } from "vuesho/highlight";
import {
  richTextToPlainText,
  walkBlocks,
  type NotionBlock,
  type NotionPageLinks,
} from "@vuesho/notion/internal";
import { NotionRenderer, type NotionCodeHighlighter, type NotionComponents } from "../ui";
import ChildPage from "./ChildPage.vue";
import { DatesKey, PagesKey } from "./context";
import LinkToPage from "./LinkToPage.vue";
import MeetingNotes from "./MeetingNotes.vue";

/**
 * Renders a Notion page with the renderer of `@vuesho/notion/ui` and the props of the plugin, so the links to the pages
 * of the source lead to their pages of the site, and meeting notes show the dates that the server formatted.
 * `components` replace the components of the blocks of a type.
 */
const props = defineProps({
  blocks: { type: Array as PropType<NotionBlock[]>, required: true },
  code: { type: Object as PropType<Record<string, HighlightedCode>>, default: () => ({}) },
  pages: { type: Object as PropType<NotionPageLinks>, default: () => ({}) },
  dates: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
  components: { type: Object as PropType<NotionComponents>, default: () => ({}) },
});

provide(PagesKey, () => props.pages);
provide(DatesKey, () => props.dates);

const components = computed<NotionComponents>(() => ({
  child_page: ChildPage,
  link_to_page: LinkToPage,
  meeting_notes: MeetingNotes,
  transcription: MeetingNotes,
  ...props.components,
}));

// The server highlighted the code blocks by their ID, which keeps the code out of the keys of what the page receives,
// while the renderer asks for the code and its language.
const highlighted = computed(() => {
  const out = new Map<string, HighlightedCode>();
  walkBlocks(props.blocks, (block) => {
    if (block.type !== "code") return;

    const value = props.code[block.id];
    if (value) {
      out.set(`${block.code.language}\0${richTextToPlainText(block.code.rich_text)}`, value);
    }
  });

  return out;
});

// The HTML of the server, with the attributes of its `<pre>`, like the class `shiki`, on the `<code>` that holds it. Its
// `tabindex` stays off, since the viewport of the code block is the one that takes the focus.
const highlightCode = computed<NotionCodeHighlighter | false>(
  () =>
    highlighted.value.size > 0 &&
    ((code, language) => {
      const value = highlighted.value.get(`${language}\0${code}`);
      if (!value) return code;

      const { tabindex: _, ...pre } = value.pre;
      return h("code", {
        ...pre,
        ...value.code,
        class: [pre.class, value.code.class],
        innerHTML: value.html,
      });
    }),
);
</script>

<template>
  <NotionRenderer :blocks="blocks" :components="components" :highlight-code="highlightCode" />
</template>
