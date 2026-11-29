<script setup lang="ts">
import type { PropType } from "vue";
import { richTextToPlainText, type NotionBlockOfType } from "../../blocks";
import { NotionCaption } from "../link-card";

defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"image">>, required: true },
  fileUrl: { type: String, default: undefined },
});
</script>

<template>
  <figure class="my-5" data-notion-block="image">
    <img
      v-if="fileUrl"
      :alt="richTextToPlainText(block.image.caption)"
      class="block h-auto max-w-full rounded-xl"
      decoding="async"
      loading="lazy"
      :src="fileUrl"
    />
    <NotionCaption :value="block.image.caption" />
  </figure>
</template>
