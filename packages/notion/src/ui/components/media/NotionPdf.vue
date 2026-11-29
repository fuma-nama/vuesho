<script setup lang="ts">
import type { PropType } from "vue";
import { richTextToPlainText, type NotionBlockOfType } from "../../blocks";
import { NotionCaption, NotionLinkCard } from "../link-card";

defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"pdf">>, required: true },
  fileUrl: { type: String, default: undefined },
});
// The frame is unreliable on mobile browsers, so the file itself is always offered.
</script>

<template>
  <figure v-if="fileUrl" class="my-5" data-notion-block="pdf">
    <iframe
      class="block h-[min(44rem,75vh)] w-full rounded-xl border border-fd-border bg-fd-muted"
      loading="lazy"
      :src="fileUrl"
      :title="richTextToPlainText(block.pdf.caption) || 'PDF document'"
    />
    <NotionLinkCard kind="pdf" label="Open PDF" :url="fileUrl" />
    <NotionCaption :value="block.pdf.caption" />
  </figure>
</template>
