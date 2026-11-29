<script setup lang="ts">
import type { PropType } from "vue";
import NotionLinkCard from "./NotionLinkCard.vue";

/** Links to another Notion page or database, which live outside the generated site. */
defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String as PropType<"database" | "page">, required: true },
});
</script>

<template>
  <NotionLinkCard
    :kind="type"
    :label="label"
    :url="`https://www.notion.so/${id.replaceAll('-', '')}`"
  />
</template>
