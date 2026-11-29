<script setup lang="ts">
import type { PropType } from "vue";
import type { NotionBlockOfType } from "../../blocks";
import { NotionCaption, NotionLinkCard } from "../link-card";

defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"file">>, required: true },
  fileUrl: { type: String, default: undefined },
});
</script>

<template>
  <figure class="my-5" data-notion-block="file">
    <NotionLinkCard v-if="fileUrl" kind="file" :label="block.file.name" :url="fileUrl" />
    <template v-else>{{ block.file.name }}</template>
    <NotionCaption :value="block.file.caption" />
  </figure>
</template>
