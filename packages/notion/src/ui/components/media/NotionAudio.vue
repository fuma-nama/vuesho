<script setup lang="ts">
import type { PropType } from "vue";
import type { NotionBlockOfType } from "../../blocks";
import { canRenderNativeMedia } from "../../url";
import { NotionCaption, NotionLinkCard } from "../link-card";

defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"audio">>, required: true },
  fileUrl: { type: String, default: undefined },
});
</script>

<template>
  <figure v-if="fileUrl" class="my-5" data-notion-block="audio">
    <audio
      v-if="canRenderNativeMedia(fileUrl, block.audio.type === 'file', 'audio')"
      class="block w-full"
      controls
      preload="none"
      :src="fileUrl"
    />
    <NotionLinkCard v-else kind="audio" :url="fileUrl" />
    <NotionCaption :value="block.audio.caption" />
  </figure>
</template>
