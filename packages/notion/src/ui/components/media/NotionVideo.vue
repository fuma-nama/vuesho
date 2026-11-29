<script setup lang="ts">
import { computed, type PropType } from "vue";
import { richTextToPlainText, type NotionBlockOfType } from "../../blocks";
import { canRenderNativeMedia, getEmbedUrl } from "../../url";
import { NotionCaption, NotionLinkCard } from "../link-card";
import NotionEmbedFrame from "./NotionEmbedFrame.vue";

const props = defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"video">>, required: true },
  fileUrl: { type: String, default: undefined },
});
const caption = computed(() => richTextToPlainText(props.block.video.caption));
const embedUrl = computed(() => (props.fileUrl ? getEmbedUrl(props.fileUrl) : undefined));
</script>

<template>
  <figure v-if="fileUrl" class="my-5" data-notion-block="video">
    <video
      v-if="canRenderNativeMedia(fileUrl, block.video.type === 'file', 'video')"
      class="block h-auto max-w-full rounded-xl"
      controls
      preload="metadata"
      :src="fileUrl"
    />
    <NotionEmbedFrame v-else-if="embedUrl" :title="caption || 'Embedded video'" :url="embedUrl" />
    <NotionLinkCard v-else kind="video" :label="caption || undefined" :url="fileUrl" />
    <NotionCaption :value="block.video.caption" />
  </figure>
</template>
