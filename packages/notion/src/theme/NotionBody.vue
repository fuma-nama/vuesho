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

const codeKey = (language: string, code: string) => `${language}\0${code}`;
const highlightedByCode = computed(() => {
  const out = new Map<string, HighlightedCode>();
  walkBlocks(props.blocks, (block) => {
    if (block.type !== "code") return;

    const value = props.code[block.id];
    if (value) {
      out.set(codeKey(block.code.language, richTextToPlainText(block.code.rich_text)), value);
    }
  });

  return out;
});

const highlightCode = computed<NotionCodeHighlighter | false>(
  () =>
    highlightedByCode.value.size > 0 &&
    ((code, language) => {
      const value = highlightedByCode.value.get(codeKey(language, code));
      if (!value) return code;

      // The viewport of the code block takes the focus, so `tabindex` stays off.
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
