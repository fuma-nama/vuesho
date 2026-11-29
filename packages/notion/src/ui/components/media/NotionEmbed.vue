<script setup lang="ts">
import { computed, type PropType } from "vue";
import { richTextToPlainText, type NotionBlockOfType } from "../../blocks";
import { getEmbedUrl, getUrlLabel } from "../../url";
import { NotionCaption, NotionLinkCard } from "../link-card";
import NotionEmbedFrame from "./NotionEmbedFrame.vue";

const props = defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"embed">>, required: true },
  fileUrl: { type: String, default: undefined },
});
const url = computed(() => props.fileUrl ?? props.block.embed.url);
const caption = computed(() => richTextToPlainText(props.block.embed.caption));
const embedUrl = computed(() => getEmbedUrl(url.value));
</script>

<template>
  <NotionLinkCard
    v-if="!embedUrl"
    :caption="block.embed.caption"
    kind="embed"
    :label="caption || undefined"
    :url="url"
  />
  <figure v-else class="my-5" data-notion-block="embed">
    <NotionEmbedFrame :title="caption || getUrlLabel(url)" :url="embedUrl" />
    <NotionCaption :value="block.embed.caption" />
  </figure>
</template>
